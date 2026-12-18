import { useEffect, useRef } from 'react'
import { flightUnit, type FlightLook } from '../../../shared/flight'
import { animationFor } from '../sprites'
import { lookAt, NO_VIBE, paintLook, type GearPose, type Vibe } from '../sprites/paint'
import { ART } from '../sprites/types'

const NO_GEAR: GearPose = { gear: null, pose: 'off' }

/**
 * O boneco jogado pela tela, na janelinha dele: os pés ficam no centro da base, e quem a move é o main (`main/flight.ts`).
 * Com a janelinha escondida, o navegador para o `requestAnimationFrame`: nada roda.
 */
export function FlyingBuddy() {
  const canvasRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const canvas = canvasRef.current
    const ctx = canvas?.getContext('2d')
    if (!canvas || !ctx) return
    let look: FlightLook | null = null
    /** Do que ele tinha por cima, só a roupa da festa vai junto. */
    let vibe: Vibe = NO_VIBE
    let start = 0
    let unit = 0
    let drawn = ''
    let transform = ''
    /** Desenhou o pedido mais novo: avisa o main no quadro seguinte, quando ele já está na tela. */
    let told = true
    let raf = 0

    const tick = (t: number): void => {
      raf = requestAnimationFrame(tick)
      if (!look) return
      if (!told && drawn) {
        told = true
        window.buddy.flightReady()
      }
      // Passou para um monitor de outra escala: a arte continua em pixels inteiros de tela.
      const scale = window.devicePixelRatio || 1
      const px = flightUnit(look.size, scale)
      if (px !== unit) {
        unit = px
        canvas.width = canvas.height = ART * px
        drawn = ''
      }
      const anim = animationFor(look.anim)
      const left = Math.round((window.innerWidth / 2) * scale) - (look.flip ? ART - anim.originX : anim.originX) * px
      const top = Math.round(window.innerHeight * scale) - ART * px
      const next = `translate(${left / scale}px, ${top / scale}px)${look.flip ? ' scaleX(-1)' : ''}`
      const side = `${(ART * px) / scale}px`
      if (next !== transform) canvas.style.transform = transform = next
      if (side !== canvas.style.width) canvas.style.width = canvas.style.height = side

      const frame = Math.floor((Math.max(0, t - start) / 1000) * anim.fps) % anim.frameCount
      const pose = lookAt(look.anim, frame, NO_GEAR, null, true, t, vibe)
      if (pose.key === drawn) return
      drawn = pose.key
      paintLook(ctx, px, anim, pose, look.slot)
    }

    const off = window.buddy.onFlight((next) => {
      if (next.anim !== look?.anim) start = performance.now()
      look = next
      vibe = { ...NO_VIBE, costume: next.costume }
      // Outro boneco pode ter os mesmos quadros do anterior: desenha de novo sempre.
      drawn = ''
      told = false
    })
    raf = requestAnimationFrame(tick)
    window.buddy.flightReady()
    return () => {
      off()
      cancelAnimationFrame(raf)
    }
  }, [])

  return <canvas ref={canvasRef} className="buddy" aria-hidden="true" />
}
