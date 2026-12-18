import { useContext, useEffect, useRef, useState } from 'react'
import type { FestiveKind } from '../../../shared/festive'
import { pixelCanvas } from '../components/Buddy'
import { ANIMATIONS, type AnimName } from '../sprites'
import { beachChair } from '../sprites/idle'
import { lookAt, paintLook, NO_VIBE, type GearPose } from '../sprites/paint'
import { fittingFrame } from './fitting'
import { PageVisible } from './pageVisible'

/** Quanto tempo entre dois quadros do provador: o mais rápido que uma animação anda é 8 fps. */
const TICK_MS = 125
/** Onde ele senta na cadeira de praia, como no widget. */
const CHAIR_ANIMS: readonly AnimName[] = ['idle', 'grab', 'gaming']
const NO_GEAR: GearPose = { gear: null, pose: 'off' }
const REDUCED = '(prefers-reduced-motion: reduce)'

/**
 * Todas as animações com a roupa de `kind`, uma ao lado da outra. Um canvas por entrada de `ANIMATIONS`, então animação
 * nova entra sozinha. Um só relógio para todos, desligado enquanto a página está escondida; cada canvas só redesenha
 * quando o quadro muda.
 */
export function FittingRoom({ kind, forceMotion, label }: Readonly<{ kind: FestiveKind; forceMotion: boolean; label: string }>) {
  const visible = useContext(PageVisible)
  const room = useRef<HTMLDivElement>(null)
  const [reduced, setReduced] = useState(() => window.matchMedia(REDUCED).matches)
  useEffect(() => {
    const query = window.matchMedia(REDUCED)
    const follow = (): void => setReduced(query.matches)
    follow()
    query.addEventListener('change', follow)
    return () => query.removeEventListener('change', follow)
  }, [])
  const still = reduced && !forceMotion

  useEffect(() => {
    const host = room.current
    if (!visible || !host) return
    const cells = [...host.querySelectorAll<HTMLCanvasElement>('canvas[data-anim]')].flatMap((canvas) => {
      const ctx = canvas.getContext('2d')
      return ctx ? [{ ctx, name: canvas.dataset.anim as AnimName, px: pixelCanvas(canvas).px, drawn: '' }] : []
    })
    const start = performance.now()
    const tick = (): void => {
      const t = performance.now() - start
      for (const cell of cells) {
        const anim = ANIMATIONS[cell.name]
        const look = lookAt(cell.name, fittingFrame(anim, t, still), NO_GEAR, null, still, t, { ...NO_VIBE, costume: kind })
        if (look.key === cell.drawn) continue
        cell.drawn = look.key
        paintLook(cell.ctx, cell.px, anim, look, 0, CHAIR_ANIMS.includes(cell.name) ? beachChair : undefined)
      }
    }
    tick()
    const timer = window.setInterval(tick, TICK_MS)
    return () => window.clearInterval(timer)
  }, [visible, kind, still])

  return (
    <div className="fitting" role="img" aria-label={label} ref={room}>
      {(Object.keys(ANIMATIONS) as AnimName[]).map((name) => (
        <canvas key={name} data-anim={name} className="fitting__cell" aria-hidden="true" />
      ))}
    </div>
  )
}
