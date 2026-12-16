import { useEffect, useRef } from 'react'
import type { BuddyState } from '../../../shared/types'
import { ANIMATIONS, MOVES, type AnimName } from '../sprites'
import { interactive } from '../interactive'

// Só os estados que já têm arte; os demais entram na etapa 5.
const STATES = (Object.keys(ANIMATIONS) as AnimName[]).filter(
  (k): k is BuddyState => !(MOVES as readonly string[]).includes(k)
)

export function DebugPanel({
  forced,
  onForce,
  music,
  onMusic
}: Readonly<{
  forced: BuddyState | null
  onForce: (s: BuddyState | null) => void
  /** Força o Spotify tocando (fone e dança). */
  music: boolean
  onMusic: (on: boolean) => void
}>) {
  const hovered = useRef(false)

  // Fechar o painel debaixo do mouse não dispara pointerleave: libera os cliques aqui.
  useEffect(
    () => () => {
      if (hovered.current) window.buddy.setInteractive(false)
    },
    []
  )

  return (
    <div
      className="debug"
      role="toolbar"
      aria-label="Forçar estado do bonequinho"
      onPointerEnter={() => {
        hovered.current = true
        interactive.onPointerEnter()
      }}
      onPointerLeave={() => {
        hovered.current = false
        interactive.onPointerLeave()
      }}
    >
      <button type="button" aria-pressed={forced === null} onClick={() => onForce(null)}>
        auto
      </button>
      {STATES.map((s) => (
        <button key={s} type="button" aria-pressed={forced === s} onClick={() => onForce(s)}>
          {s}
        </button>
      ))}
      <button type="button" aria-pressed={music} onClick={() => onMusic(!music)}>
        música
      </button>
    </div>
  )
}
