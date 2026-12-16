import { useEffect, useRef } from 'react'
import type { Rect } from '../../../shared/layout'
import { overlayFor } from '../../../shared/meeting'
import type { MeetingState, MusicState } from '../../../shared/types'
import { animationFor, poseAt, type AnimName } from '../sprites'
import { ART, type Animation } from '../sprites/types'
import { drawMusic, grooveOffset, NO_GROOVE, noteAt } from '../sprites/music'
import { drawHeadset, gearFor, gearPose, type Gear } from '../sprites/headset'
import { goalKey, type Goal } from '../stage'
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
}

/**
 * Um bonequinho. Posição e frame mudam a cada quadro, então vivem em variáveis do loop
 * (não em estado do React) e são aplicados direto no canvas. Quem decide para onde ele vai é o palco (`stage.ts`).
 */
export function Buddy({ goal, from, tint, forceMotion, music, meeting, card, onArrive }: Readonly<BuddyProps>) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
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
    let raf = 0
    // Fone ou headset: até o main mandar música e reunião, nada anima (abriu tocando ou em reunião = já na cabeça).
    let gearKnown = false
    let gearFrom: Gear | null = null
    let gearTo: Gear | null = null
    let gearAt = -Infinity

    const tick = (t: number): void => {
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
      const name: AnimName = seg ? (seg.anim ?? 'walk') : cur.anim
      const flip = seg ? !!seg.flip : cur.flip
      if (name !== animName) {
        animName = name
        animStart = t
      }
      // Numa cena a dois, o quadro vem do relógio de todos: os dois batem juntos. O timestamp do rAF pode ser
      // anterior ao performance.now() do início: nunca negativo.
      const pose = poseAt(name, !seg && cur.sync ? t : Math.max(0, t - animStart))
      const anim = animationFor(pose.name)

      const next = placement(anim, pos.x, pos.y, css, flip)
      if (next !== transform) canvas.style.transform = transform = next

      const music = musicRef.current
      const meeting = meetingRef.current
      const wear = gearFor(overlayFor(music, meeting))
      if (wear !== gearTo) {
        gearFrom = gearKnown ? gearTo : null
        gearAt = gearKnown ? t : -Infinity
        gearTo = wear
      }
      gearKnown = music !== null && meeting !== null
      const gear = gearPose(gearFrom, gearTo, gearAt, t)
      // Só dança de fone de música: em reunião (ou trocando o headset pelo fone) fica parado.
      const grooving = gear.gear === 'phones' && !!music?.playing && !still() && !NO_GROOVE.includes(pose.name)
      const groove = grooving ? grooveOffset(t) : { dx: 0, dy: 0 }
      const note = grooving ? noteAt(t) : null
      const head = anim.head?.(pose.frame) ?? null

      const key = `${pose.name}:${pose.frame}:${gear.gear}:${gear.pose}:${groove.dx},${groove.dy}:${note?.x},${note?.y}`
      if (key !== drawnKey) {
        drawnKey = key
        ctx.setTransform(1, 0, 0, 1, 0, 0)
        ctx.clearRect(0, 0, canvas.width, canvas.height)
        ctx.setTransform(px, 0, 0, px, groove.dx * px, groove.dy * px)
        ctx.imageSmoothingEnabled = false
        anim.draw(ctx, pose.frame, tint)
        if (head) drawMusic(ctx, head, gear.gear === 'phones' ? gear.pose : 'off', note)
        if (head && gear.gear === 'headset') {
          drawHeadset(ctx, head, gear.pose, (x, y) => anim.covers?.(pose.frame, x, y) ?? false)
        }
      }
      raf = requestAnimationFrame(tick)
    }

    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [tint])

  return <canvas ref={canvasRef} className="buddy" aria-hidden="true" />
}
