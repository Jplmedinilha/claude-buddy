import { useEffect, useRef } from 'react'
import type { Rect } from '../../../shared/layout'
import { FireworksSim, particleColor, type ShowSpec } from '../fireworks'
import { artUnit } from './Buddy'

interface FireworksProps {
  show: ShowSpec
  card: Rect
  width: number
  height: number
  /** O show acabou (tempo e última faísca): o canvas e o loop somem. */
  onDone: () => void
}

/**
 * O canvas dos fogos: monta no início do show e desmonta no fim, junto com o \`requestAnimationFrame\` (o único loop novo,
 * que só existe durante um show). Do tamanho da janela, por cima do card e dos bonecos, sem receber clique. Cada
 * partícula é um quadrado de 1 pixel de arte, em pixel inteiro de tela.
 */
export function Fireworks({ show, card, width, height, onDone }: Readonly<FireworksProps>) {
  const ref = useRef<HTMLCanvasElement>(null)
  const doneRef = useRef(onDone)
  doneRef.current = onDone

  useEffect(() => {
    const canvas = ref.current
    const ctx = canvas?.getContext('2d')
    if (!canvas || !ctx) return
    const dpr = window.devicePixelRatio || 1
    canvas.width = Math.round(width * dpr)
    canvas.height = Math.round(height * dpr)
    ctx.imageSmoothingEnabled = false
    const unit = artUnit()
    /** Lado da partícula em pixels de tela (inteiro, como a pixel art dos bonecos). */
    const px = Math.round(unit * dpr)
    const sim = new FireworksSim({ width, height, card, unit })
    sim.begin(show, performance.now())
    let raf = 0
    const frame = (t: number): void => {
      sim.step(t)
      ctx.clearRect(0, 0, canvas.width, canvas.height)
      for (const p of sim.particles) {
        ctx.fillStyle = particleColor(p, t)
        ctx.fillRect(Math.round(p.x) * px, Math.round(p.y) * px, px, px)
      }
      if (sim.done(t)) {
        doneRef.current()
        return
      }
      raf = requestAnimationFrame(frame)
    }
    raf = requestAnimationFrame(frame)
    return () => cancelAnimationFrame(raf)
    // Um show por montagem: quem troca de show troca a \`key\` do componente.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  return <canvas ref={ref} className="fireworks" style={{ width, height }} aria-hidden="true" />
}
