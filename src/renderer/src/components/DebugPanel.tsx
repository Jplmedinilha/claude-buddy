import { useEffect, useRef } from 'react'
import { FESTIVE_KINDS, type FestiveKind } from '../../../shared/festive'
import type { Mood } from '../../../shared/mood'
import type { BuddyState, MeetingState } from '../../../shared/types'
import { SHOW_LEVELS, type ShowLevel } from '../../../shared/workday'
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

/** O que o debug força na vida dos bonecos e no expediente. */
export interface LifeDebug {
  /** Somado ao horário do expediente (ms). */
  offsetMs: number
  /** Dia da semana forçado (0 = domingo). */
  weekday: number | null
  mood: Mood | null
  /** Roupa forçada (`null` = a da época). */
  costume: FestiveKind | null
}

const HOUR = 3_600_000
const DAYS = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb']
const MOODS: Mood[] = ['calm', 'sweat', 'panic']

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
  life: LifeDebug
  onLife: (l: LifeDebug) => void
  onShow: (level: ShowLevel) => void
  /** Comemoração do reset da sessão. */
  onReset: () => void
  /** Dormir e alongar agora (o primeiro boneco). */
  onNap: () => void
  onStretch: () => void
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
  maxBuddies,
  life,
  onLife,
  onShow,
  onReset,
  onNap,
  onStretch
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
      <span className="debug__break" />
      {SHOW_LEVELS.map((level) => (
        <button key={level} type="button" onClick={() => onShow(level)}>
          {level}
        </button>
      ))}
      <button type="button" onClick={onReset}>
        reset da sessão
      </button>
      <button type="button" onClick={onNap}>
        dormir agora
      </button>
      <button type="button" onClick={onStretch}>
        alongar agora
      </button>
      <button type="button" onClick={() => window.buddy.showNews()}>
        novidades
      </button>
      <span className="debug__break" />
      <button type="button" onClick={() => onLife({ ...life, offsetMs: life.offsetMs - HOUR })}>
        −1 h
      </button>
      <button type="button" aria-pressed={life.offsetMs === 0} onClick={() => onLife({ ...life, offsetMs: 0 })}>
        {life.offsetMs === 0 ? 'hora real' : `${life.offsetMs > 0 ? '+' : ''}${Math.round(life.offsetMs / 60_000)} min`}
      </button>
      <button type="button" onClick={() => onLife({ ...life, offsetMs: life.offsetMs + 15 * 60_000 })}>
        +15 min
      </button>
      <button type="button" onClick={() => onLife({ ...life, offsetMs: life.offsetMs + HOUR })}>
        +1 h
      </button>
      <button type="button" aria-pressed={life.weekday === null} onClick={() => onLife({ ...life, weekday: null })}>
        dia real
      </button>
      {DAYS.map((d, i) => (
        <button key={d} type="button" aria-pressed={life.weekday === i} onClick={() => onLife({ ...life, weekday: i })}>
          {d}
        </button>
      ))}
      <span className="debug__break" />
      <button type="button" aria-pressed={life.mood === null} onClick={() => onLife({ ...life, mood: null })}>
        uso real
      </button>
      {MOODS.map((m) => (
        <button key={m} type="button" aria-pressed={life.mood === m} onClick={() => onLife({ ...life, mood: m })}>
          {m}
        </button>
      ))}
      <span className="debug__break" />
      <button type="button" aria-pressed={life.costume === null} onClick={() => onLife({ ...life, costume: null })}>
        roupa real
      </button>
      {FESTIVE_KINDS.map((k) => (
        <button key={k} type="button" aria-pressed={life.costume === k} onClick={() => onLife({ ...life, costume: k })}>
          {k}
        </button>
      ))}
    </div>
  )
}
