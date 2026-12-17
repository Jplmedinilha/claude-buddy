import { useEffect, useRef } from 'react'
import type { Rect } from '../../../shared/layout'
import { restAnim } from '../../../shared/life'
import type { MeetingState, MusicState } from '../../../shared/types'
import { interactive } from '../interactive'
import type { CrewVibe } from '../life'
import { animationFor, poseAt, type AnimName } from '../sprites'
import { CHEER_CYCLE_MS } from '../sprites/cheering'
import { HEART_MS } from '../sprites/heart'
import { ART, type Animation } from '../sprites/types'
import { GearTrack, lookAt, paintLook } from '../sprites/paint'
import { BODY_HALF, goalKey, type Goal } from '../stage'
import { floorY, pathTo, pointAt, type Segment, type Spot } from '../world'

/** Pixels CSS por pixel de arte (antes de arredondar para a densidade da tela). */
const SCALE = 3

/** Pixels de tela por pixel de arte: escala inteira, para a pixel art ficar nítida em qualquer DPI. */
const screenPx = (): number => Math.max(1, Math.round(SCALE * (window.devicePixelRatio || 1)))

/** Pixels CSS por pixel de arte, já arredondado (o palco usa para medir as distâncias das cenas). */
export const artUnit = (): number => screenPx() / (window.devicePixelRatio || 1)

/** Dimensiona o canvas. Devolve pixels de tela (`px`) e pixels CSS (`css`) por pixel de arte. */
export function pixelCanvas(canvas: HTMLCanvasElement): { px: number; css: number } {
  const px = screenPx()
  const css = artUnit()
  canvas.width = canvas.height = ART * px
  canvas.style.width = canvas.style.height = `${ART * css}px`
  return { px, css }
}

/** Posição do canvas para a origem da animação ficar em `x` e o chão dela em `y`; espelhado, vira pelo centro. */
export function placement(anim: Animation, x: number, y: number, css: number, flip: boolean): string {
  const origin = flip ? ART - anim.originX : anim.originX
  const left = Math.round(x - origin * css)
  const top = Math.round(y - (anim.baseY ?? ART) * css)
  return `translate(${left}px, ${top}px)${flip ? ' scaleX(-1)' : ''}`
}

/** Objeto fixo do cenário (cadeira, cooler): fica no lugar mesmo quando o bonequinho sai. */
export function Prop({ anim, spot, card, flip = false }: Readonly<{ anim: Animation; spot: Spot; card: Rect; flip?: boolean }>) {
  const canvasRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const canvas = canvasRef.current
    const ctx = canvas?.getContext('2d')
    if (!canvas || !ctx) return
    const { px, css } = pixelCanvas(canvas)
    canvas.style.transform = placement(anim, spot.x, floorY(spot.floor, card), css, flip)
    ctx.setTransform(px, 0, 0, px, 0, 0)
    ctx.imageSmoothingEnabled = false
    anim.draw(ctx, 0)
  }, [anim, spot.x, spot.floor, card, flip])

  return <canvas ref={canvasRef} className="buddy" aria-hidden="true" />
}

/** Um trecho do caminho; `anim` troca a animação de andar (ex.: levantar da cadeira, parado). */
type Step = Segment & { anim?: AnimName; flip?: boolean }

/** Antes de sair da cadeira, um trecho parado para a animação de levantar (virado para o lado da cadeira). */
function leave(spot: Spot, flip: boolean, card: Rect): Step {
  const a = animationFor('standUp')
  const here = { x: spot.x, y: floorY(spot.floor, card) }
  return { from: here, to: here, hop: false, ms: (a.frameCount / a.fps) * 1000, end: spot, anim: 'standUp', flip }
}

/** Altura da área clicável, em pixels de arte (o corpo com o chapéu). */
const POKE_H = 22
/** 5 cliques em 3 s: fica tonto por 2 s. */
const DIZZY_CLICKS = 5
const DIZZY_WINDOW_MS = 3_000
const DIZZY_MS = 2_000
/** Onde ele dorme: na cadeira, com cerveja ou videogame na mão. */
const NAPS_IN: readonly AnimName[] = ['idle', 'gaming', 'grab']

/**
 * O clique num boneco (com a reação ligada): pulinho com coração; 5 cliques em 3 s, tonto por 2 s. Quem chama o aviso
 * ignora (o aviso continua até o Claude Code receber atenção). Devolve o que mudou no desenho.
 */
export class PokeTrack {
  private clicks: number[] = []
  bounceUntil = 0
  heartUntil = 0
  dizzyUntil = 0

  /** Clicou em `t` com o boneco fazendo `anim`. `false` = ignorado. */
  poke(t: number, anim: AnimName): boolean {
    if (anim === 'waving') return false
    this.clicks = [...this.clicks.filter((c) => t - c < DIZZY_WINDOW_MS), t]
    if (this.clicks.length >= DIZZY_CLICKS) {
      this.clicks = []
      this.dizzyUntil = t + DIZZY_MS
      return true
    }
    this.bounceUntil = t + CHEER_CYCLE_MS
    this.heartUntil = t + HEART_MS
    return true
  }

  /** Susto de quem acorda: um pulinho, sem coração. */
  startle(t: number): void {
    this.bounceUntil = t + CHEER_CYCLE_MS
  }

  /** O que desenhar no lugar da animação em `t` (ou `null`). */
  override(t: number): AnimName | null {
    if (t < this.dizzyUntil) return 'dizzy'
    if (t < this.bounceUntil) return 'cheering'
    return null
  }
}

interface BuddyProps {
  goal: Goal
  /** Vem andando daqui até o objetivo na primeira vez (boneco que acabou de chegar). */
  from: Spot | null
  /** Cor do boneco (índice em `TINTS`). */
  tint: number
  forceMotion: boolean
  music: MusicState | null
  /** Em reunião: headset no lugar do fone, sem dança (`overlayFor`). */
  meeting: MeetingState | null
  card: Rect
  /** Chegou no objetivo (`goalKey`): o palco usa para começar a contar o tempo de uma cena. */
  onArrive: (key: string) => void
  vibe: CrewVibe
  /** Cochilando (o desenho só mostra na cadeira). */
  asleep: boolean
  /** Muda a cada susto (acordou com um evento): um pulinho. */
  startle: number
  /** Clicou dormindo: acorda (com o susto). */
  onWake: () => void
}

/**
 * Um bonequinho. Posição e frame mudam a cada quadro, então vivem em variáveis do loop
 * (não em estado do React) e são aplicados direto no canvas. Quem decide para onde ele vai é o palco (`stage.ts`).
 */
export function Buddy({ goal, from, tint, forceMotion, music, meeting, card, onArrive, vibe, asleep, startle, onWake }: Readonly<BuddyProps>) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const pokeRef = useRef<HTMLDivElement>(null)
  const vibeRef = useRef(vibe)
  const asleepRef = useRef(asleep)
  const onWakeRef = useRef(onWake)
  const track = useRef(new PokeTrack()).current
  /** O que ele está desenhando agora e se está andando (para o clique). */
  const nowRef = useRef<{ anim: AnimName; walking: boolean }>({ anim: goal.anim, walking: false })
  const hovered = useRef(false)

  useEffect(() => {
    vibeRef.current = vibe
    asleepRef.current = asleep
    onWakeRef.current = onWake
  }, [vibe, asleep, onWake])

  // Acordou com um evento: o susto (pulinho) na hora.
  const firstStartle = useRef(startle)
  useEffect(() => {
    if (startle !== firstStartle.current) track.startle(performance.now())
  }, [startle, track])

  // Sumiu com o mouse em cima: sem o `pointerleave`, a janela ficaria segurando o mouse.
  useEffect(
    () => () => {
      if (hovered.current) window.buddy.setInteractive(false)
    },
    []
  )
  const goalRef = useRef(goal)
  const forceMotionRef = useRef(forceMotion)
  const musicRef = useRef(music)
  const meetingRef = useRef(meeting)
  const cardRef = useRef(card)
  const onArriveRef = useRef(onArrive)
  const fromRef = useRef(from)

  useEffect(() => {
    goalRef.current = goal
    forceMotionRef.current = forceMotion
    musicRef.current = music
    meetingRef.current = meeting
    cardRef.current = card
    onArriveRef.current = onArrive
  }, [goal, forceMotion, music, meeting, card, onArrive])

  useEffect(() => {
    const canvas = canvasRef.current
    const ctx = canvas?.getContext('2d')
    if (!canvas || !ctx) return

    const { px, css } = pixelCanvas(canvas)

    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)')
    const still = (): boolean => reduceMotion.matches && !forceMotionRef.current
    let card = cardRef.current
    /** O objetivo que ele está seguindo agora (o do palco pode ter mudado no meio de um pulo). */
    let cur = goalRef.current
    const start = fromRef.current
    let spot: Spot = start && !still() ? start : cur.spot
    let segs: Step[] = start && !still() ? pathTo(start, cur.spot, card) : []
    let segStart = performance.now()
    let arrivedKey = ''
    let animName: AnimName = cur.anim
    let animStart = performance.now()
    let drawnKey = ''
    let transform = ''
    let pokeTransform = ''
    let raf = 0
    let lastT = performance.now()
    const gear = new GearTrack()

    const tick = (t: number): void => {
      const dt = Math.max(0, t - lastT)
      lastT = t
      // O pulinho (clique, susto) pausa a caminhada: ele pula onde está e depois segue.
      const override = track.override(t)
      if (override && segs.length > 0) segStart += dt
      // Trocou o tamanho do card (modo compacto): reaparece direto no lugar novo.
      if (cardRef.current !== card) {
        card = cardRef.current
        segs = []
        cur = goalRef.current
        spot = cur.spot
      }
      let boundary = segs.length === 0
      if (segs.length > 0 && t - segStart >= segs[0].ms) {
        spot = segs[0].end
        segs.shift()
        segStart = t
        boundary = true
      }
      const want = goalRef.current
      if (goalKey(want) !== goalKey(cur)) {
        // Troca de destino entre trechos ou no meio de uma caminhada; nunca no meio de um pulo nem ao levantar.
        const seg = segs[0]
        if (boundary || (!seg.hop && !seg.anim)) {
          if (!boundary) {
            const p = pointAt(seg, Math.min(1, (t - segStart) / seg.ms))
            spot = { x: p.x, floor: seg.end.floor }
          }
          const seated = segs.length === 0 && cur.anim === 'idle'
          const prev = cur
          cur = want
          segs = still() ? [] : pathTo(spot, cur.spot, card)
          if (segs.length > 0 && seated) segs = [leave(spot, prev.flip, card), ...segs]
          // Comemorar ou alongar na frente da cadeira: levanta antes, no mesmo lugar.
          else if (seated && !still() && (cur.anim === 'cheering' || cur.anim === 'stretching')) segs = [leave(spot, prev.flip, card)]
          if (segs.length === 0) spot = cur.spot
          segStart = t
        }
      }
      if (segs.length === 0 && arrivedKey !== goalKey(cur)) {
        arrivedKey = goalKey(cur)
        onArriveRef.current(arrivedKey)
      }

      const seg = segs[0]
      const pos = seg ? pointAt(seg, Math.min(1, (t - segStart) / seg.ms)) : { x: spot.x, y: floorY(spot.floor, card) }
      const vibe = vibeRef.current
      // Parado, o desenho troca a cerveja pelo videogame antes da hora (o palco só pede `idle` e `perched`).
      let name: AnimName = seg ? (seg.anim ?? 'walk') : restAnim(cur.anim, vibe.minute, vibe.life)
      const flip = seg ? !!seg.flip : cur.flip
      if (override) name = override
      if (name !== animName) {
        animName = name
        animStart = t
      }
      const sleeping = asleepRef.current && !seg && !override && NAPS_IN.includes(name)
      // Numa cena a dois, o quadro vem do relógio de todos: os dois batem juntos. O timestamp do rAF pode ser
      // anterior ao performance.now() do início: nunca negativo. Dormindo, fica parado no primeiro quadro (segurando).
      const pose = sleeping
        ? { name: name === 'grab' ? ('idle' as const) : name, frame: 0 }
        : poseAt(name, !seg && cur.sync && !override ? t : Math.max(0, t - animStart))
      const anim = animationFor(pose.name)
      nowRef.current = { anim: pose.name, walking: !!seg && !override }

      const next = placement(anim, pos.x, pos.y, css, flip)
      if (next !== transform) canvas.style.transform = transform = next

      // A área clicável acompanha o corpo; andando, some (o mouse parado não pode ficar preso nela).
      const area = pokeRef.current
      if (area) {
        const walking = !!seg && !override
        const box = walking ? 'none' : `translate(${Math.round(pos.x - BODY_HALF * css)}px, ${Math.round(pos.y - POKE_H * css)}px)`
        if (box !== pokeTransform) {
          pokeTransform = box
          area.style.display = walking ? 'none' : ''
          if (!walking) area.style.transform = box
          if (walking && hovered.current) {
            hovered.current = false
            window.buddy.setInteractive(false)
          }
        }
      }

      const music = musicRef.current
      const look = lookAt(pose.name, pose.frame, gear.pose(music, meetingRef.current, t), music, still(), t, {
        party: vibe.party,
        mood: vibe.mood,
        tired: vibe.tired.has(tint),
        headlamp: vibe.headlamp && vibe.tired.has(tint),
        asleep: sleeping,
        heartUntil: track.heartUntil,
        slot: tint
      })
      if (look.key !== drawnKey) {
        drawnKey = look.key
        paintLook(ctx, px, anim, look, tint)
      }
      raf = requestAnimationFrame(tick)
    }

    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [tint, track])

  const onPoke = (): void => {
    const t = performance.now()
    if (!track.poke(t, nowRef.current.anim)) return
    if (asleepRef.current) onWakeRef.current()
  }

  return (
    <>
      <canvas ref={canvasRef} className="buddy" aria-hidden="true" />
      {vibe.clickable ? (
        <div
          ref={pokeRef}
          className="poke"
          style={{ width: BODY_HALF * 2 * artUnit(), height: POKE_H * artUnit() }}
          onClick={onPoke}
          onPointerEnter={() => {
            hovered.current = true
            interactive.onPointerEnter()
          }}
          onPointerLeave={() => {
            hovered.current = false
            interactive.onPointerLeave()
          }}
        />
      ) : null}
    </>
  )
}
