import { useEffect, useRef } from 'react'
import type { Rect } from '../../../shared/layout'
import type { BuddyState, MusicState } from '../../../shared/types'
import { animationFor, poseAt, type AnimName } from '../sprites'
import { ART, type Animation } from '../sprites/types'
import { drawMusic, grooveOffset, NO_GROOVE, noteAt, phonesPose } from '../sprites/music'
import { floorY, pathTo, pointAt, spotFor, type Segment, type Spot } from '../world'

/** Pixels CSS por pixel de arte (antes de arredondar para a densidade da tela). */
const SCALE = 3

/**
 * Dimensiona o canvas com escala inteira em pixels de tela, para a pixel art ficar nítida
 * em qualquer DPI. Devolve pixels de tela (`px`) e pixels CSS (`css`) por pixel de arte.
 */
function pixelCanvas(canvas: HTMLCanvasElement): { px: number; css: number } {
  const dpr = window.devicePixelRatio || 1
  const px = Math.max(1, Math.round(SCALE * dpr))
  const css = px / dpr
  canvas.width = canvas.height = ART * px
  canvas.style.width = canvas.style.height = `${ART * css}px`
  return { px, css }
}

/** Objeto fixo do cenário (cadeira, cooler): fica no lugar do idle mesmo quando o bonequinho sai. */
export function Prop({ anim, card }: Readonly<{ anim: Animation; card: Rect }>) {
  const canvasRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const canvas = canvasRef.current
    const ctx = canvas?.getContext('2d')
    if (!canvas || !ctx) return
    const { px, css } = pixelCanvas(canvas)
    const spot = spotFor('idle', card)
    const left = Math.round(spot.x - anim.originX * css)
    const top = Math.round(floorY(spot.floor, card) - ART * css)
    canvas.style.transform = `translate(${left}px, ${top}px)`
    ctx.setTransform(px, 0, 0, px, 0, 0)
    ctx.imageSmoothingEnabled = false
    anim.draw(ctx, 0)
  }, [anim, card])

  return <canvas ref={canvasRef} className="buddy" aria-hidden="true" />
}

/** Um trecho do caminho; `anim` troca a animação de andar (ex.: levantar da cadeira, parado). */
type Step = Segment & { anim?: AnimName }

const atChair = (s: Spot, card: Rect): boolean => {
  const chair = spotFor('idle', card)
  return s.floor === chair.floor && s.x === chair.x
}

/** Antes de sair da cadeira, um trecho parado para a animação de levantar. */
function leave(spot: Spot, card: Rect): Step[] {
  if (!atChair(spot, card)) return []
  const a = animationFor('standUp')
  const here = { x: spot.x, y: floorY(spot.floor, card) }
  return [{ from: here, to: here, hop: false, ms: (a.frameCount / a.fps) * 1000, end: spot, anim: 'standUp' }]
}

/**
 * O bonequinho. Posição e frame mudam a cada quadro, então vivem em variáveis do loop
 * (não em estado do React) e são aplicados direto no canvas.
 */
export function Buddy({
  state,
  forceMotion,
  music,
  card
}: Readonly<{ state: BuddyState; forceMotion: boolean; music: MusicState | null; card: Rect }>) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const stateRef = useRef(state)
  const forceMotionRef = useRef(forceMotion)
  const musicRef = useRef(music)
  const cardRef = useRef(card)

  useEffect(() => {
    stateRef.current = state
    forceMotionRef.current = forceMotion
    musicRef.current = music
    cardRef.current = card
  }, [state, forceMotion, music, card])

  useEffect(() => {
    const canvas = canvasRef.current
    const ctx = canvas?.getContext('2d')
    if (!canvas || !ctx) return

    const { px, css } = pixelCanvas(canvas)

    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)')
    let goal = stateRef.current
    let card = cardRef.current
    let spot: Spot = spotFor(goal, card)
    let segs: Step[] = []
    let segStart = 0
    let animName: AnimName = goal
    let animStart = performance.now()
    let drawnKey = ''
    let transform = ''
    let raf = 0
    // Fone: o primeiro estado que chega já vale (abriu com música tocando = já de fone, sem animação).
    let phonesKnown = false
    let phonesOn = false
    let phonesChangedAt = -Infinity

    const tick = (t: number): void => {
      // Trocou o tamanho do card (modo compacto): reaparece direto no lugar do estado atual.
      if (cardRef.current !== card) {
        card = cardRef.current
        segs = []
        spot = spotFor(goal, card)
      }
      let boundary = segs.length === 0
      if (segs.length > 0 && t - segStart >= segs[0].ms) {
        spot = segs[0].end
        segs.shift()
        segStart = t
        boundary = true
      }
      // Só troca de destino entre trechos, nunca no meio de um pulo.
      if (boundary && stateRef.current !== goal) {
        goal = stateRef.current
        const still = reduceMotion.matches && !forceMotionRef.current
        segs = still ? [] : pathTo(spot, spotFor(goal, card), card)
        if (segs.length > 0) segs = [...leave(spot, card), ...segs]
        if (segs.length === 0) spot = spotFor(goal, card)
        segStart = t
      }

      const seg = segs[0]
      const pos = seg ? pointAt(seg, Math.min(1, (t - segStart) / seg.ms)) : { x: spot.x, y: floorY(spot.floor, card) }
      const name: AnimName = seg ? (seg.anim ?? 'walk') : goal
      if (name !== animName) {
        animName = name
        animStart = t
      }
      // O timestamp do rAF pode ser anterior ao performance.now() do início: nunca negativo.
      const pose = poseAt(name, Math.max(0, t - animStart))
      const anim = animationFor(pose.name)

      const next = `translate(${Math.round(pos.x - anim.originX * css)}px, ${Math.round(pos.y - ART * css)}px)`
      if (next !== transform) canvas.style.transform = transform = next

      const music = musicRef.current
      if (music && music.headphones !== phonesOn) {
        phonesOn = music.headphones
        phonesChangedAt = phonesKnown ? t : -Infinity
      }
      if (music) phonesKnown = true
      const phones = phonesPose(phonesOn, phonesChangedAt, t)
      const moving = !reduceMotion.matches || forceMotionRef.current
      const grooving = !!music?.playing && moving && !NO_GROOVE.includes(pose.name)
      const groove = grooving ? grooveOffset(t) : { dx: 0, dy: 0 }
      const note = grooving ? noteAt(t) : null
      const head = anim.head?.(pose.frame) ?? null

      const key = `${pose.name}:${pose.frame}:${phones}:${groove.dx},${groove.dy}:${note?.x},${note?.y}`
      if (key !== drawnKey) {
        drawnKey = key
        ctx.setTransform(1, 0, 0, 1, 0, 0)
        ctx.clearRect(0, 0, canvas.width, canvas.height)
        ctx.setTransform(px, 0, 0, px, groove.dx * px, groove.dy * px)
        ctx.imageSmoothingEnabled = false
        anim.draw(ctx, pose.frame)
        if (head) drawMusic(ctx, head, phones, note)
      }
      raf = requestAnimationFrame(tick)
    }

    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [])

  return <canvas ref={canvasRef} className="buddy" aria-hidden="true" />
}
