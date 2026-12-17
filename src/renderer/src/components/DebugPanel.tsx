import { useEffect, useRef } from 'react'
import type { BuddyState, MeetingState } from '../../../shared/types'
import { ANIMATIONS, MOVES, type AnimName } from '../sprites'
import type { Play } from '../stage'
import { interactive } from '../interactive'

const STATES = (Object.keys(ANIMATIONS) as AnimName[]).filter(
  (k): k is BuddyState => !(MOVES as readonly string[]).includes(k)
)

const PLAYS: [Play, string][] = [
  ['help', 'ajudar'],
  ['hold', 'segurar'],
  ['pat', 'tapinha'],
  ['toast', 'brinde'],
  ['highFive', 'toca-aqui'],
  ['shuffle', 'trocar']
]

interface DebugPanelProps {
  /** Estado forçado do primeiro boneco. */
  forced: BuddyState | null
  onForce: (s: BuddyState | null) => void
  /** Quantidade de bonecos forçada (`null` = a de verdade). */
  size: number | null
  onSize: (n: number | null) => void
  /** Começa uma cena (ou troca de lugar) agora. */
  onPlay: (what: Play) => void
  /** Força o Spotify tocando (fone e dança). */
  music: boolean
  onMusic: (on: boolean) => void
  /** Força uma reunião no Teams (`null` = a de verdade). */
  meeting: MeetingState | null
  onMeeting: (m: MeetingState | null) => void
  /** Até quantos bonecos dá para forçar (o máximo das configurações). */
  maxBuddies: number
}

export function DebugPanel({
  forced,
  onForce,
  size,
  onSize,
  onPlay,
  music,
  onMusic,
  meeting,
  onMeeting,
  maxBuddies
}: Readonly<DebugPanelProps>) {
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
      aria-label="Forçar estado dos bonequinhos"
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
      <button type="button" aria-pressed={!!meeting} onClick={() => onMeeting(meeting ? null : { inMeeting: true, camera: false })}>
        reunião
      </button>
      <button
        type="button"
        aria-pressed={!!meeting?.camera}
        onClick={() => onMeeting({ inMeeting: true, camera: !meeting?.camera })}
      >
        câmera
      </button>
      <span className="debug__break" />
      <button type="button" aria-pressed={size === null} onClick={() => onSize(null)}>
        bonecos auto
      </button>
      {Array.from({ length: maxBuddies }, (_, i) => i + 1).map((n) => (
        <button key={n} type="button" aria-pressed={size === n} onClick={() => onSize(n)}>
          {n}
        </button>
      ))}
      <span className="debug__break" />
      {PLAYS.map(([what, label]) => (
        <button key={what} type="button" onClick={() => onPlay(what)}>
          {label}
        </button>
      ))}
    </div>
  )
}
