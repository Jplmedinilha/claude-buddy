import { useEffect, useRef } from 'react'
import type { Rect } from '../../../shared/layout'
import type { MeetingState } from '../../../shared/types'
import { DROP_MS, dropOffset, shutterFrame, webcam } from '../sprites/webcam'
import { floorY, webcamSpot } from '../world'
import { pixelCanvas, placement } from './Buddy'

interface WebcamProps {
  card: Rect
  meeting: MeetingState | null
  forceMotion: boolean
}

/**
 * Webcam presa no card durante a reunião. Cai e quica quando a reunião começa e sai fazendo o mesmo caminho ao contrário.
 * Abriu no meio da reunião (primeiro estado vindo do main), ou com movimento reduzido: aparece e some direto no lugar.
 */
export function Webcam({ card, meeting, forceMotion }: Readonly<WebcamProps>) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const meetingRef = useRef(meeting)
  const cardRef = useRef(card)
  const forceMotionRef = useRef(forceMotion)

  useEffect(() => {
    meetingRef.current = meeting
    cardRef.current = card
    forceMotionRef.current = forceMotion
  }, [meeting, card, forceMotion])

  useEffect(() => {
    const canvas = canvasRef.current
    const ctx = canvas?.getContext('2d')
    if (!canvas || !ctx) return
    const { px, css } = pixelCanvas(canvas)
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)')
    const still = (): boolean => reduceMotion.matches && !forceMotionRef.current

    let known = false
    let shown = false
    let shownAt = -Infinity
    let camera = false
    let cameraAt = -Infinity
    let drawnKey = ''
    let raf = 0

    const tick = (t: number): void => {
      const m = meetingRef.current
      if (m && (!known || m.inMeeting !== shown)) {
        shown = m.inMeeting
        shownAt = known && !still() ? t : -Infinity
      }
      if (m && m.camera !== camera) {
        camera = m.camera
        cameraAt = known ? t : -Infinity
      }
      if (m) known = true

      const card = cardRef.current
      const elapsed = t - shownAt
      // Começa a cair (e termina de sair) acima da borda de cima da janela.
      const height = Math.ceil(card.y / css) + 12
      const leaving = !shown && elapsed < DROP_MS
      const visible = shown || leaving
      const dy = !visible ? 0 : dropOffset(shown ? elapsed : DROP_MS - elapsed, height)
      const frame = shutterFrame(camera, cameraAt, t)

      const key = visible ? `${card.x},${card.y}:${dy}:${frame}` : 'hidden'
      if (key !== drawnKey) {
        drawnKey = key
        canvas.style.visibility = visible ? 'visible' : 'hidden'
        if (visible) {
          const spot = webcamSpot(card)
          canvas.style.transform = placement(webcam, spot.x, floorY(spot.floor, card) + dy * css, css, false)
          ctx.setTransform(1, 0, 0, 1, 0, 0)
          ctx.clearRect(0, 0, canvas.width, canvas.height)
          ctx.setTransform(px, 0, 0, px, 0, 0)
          ctx.imageSmoothingEnabled = false
          webcam.draw(ctx, frame)
        }
      }
      raf = requestAnimationFrame(tick)
    }

    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [])

  return <canvas ref={canvasRef} className="buddy" aria-hidden="true" />
}
