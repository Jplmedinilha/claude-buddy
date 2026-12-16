import type { BuddyState, MediaStatus, UsageSnapshot } from '../shared/types'

const FIVE_H = 5 * 3600_000
const WEEK = 7 * 86_400_000

/** Uso fake que oscila com o tempo e passa pela faixa vermelha (> 80%). */
export function mockUsage(now: number): UsageSnapshot {
  const wave = (periodMs: number, phase = 0): number => (Math.sin(now / periodMs + phase) + 1) / 2
  return {
    status: 'ok',
    updatedAt: now,
    fiveHour: {
      utilization: Math.round(5 + 90 * wave(8_000)),
      resetsAt: new Date(now - (now % FIVE_H) + FIVE_H).toISOString()
    },
    sevenDay: {
      utilization: Math.round(10 + 50 * wave(20_000, 1)),
      resetsAt: new Date(now - (now % WEEK) + WEEK).toISOString()
    }
  }
}

/** Todos os estados, com tempo para ver cada um; volta ao idle no meio para mostrar levantar e sentar. */
export const CYCLE: [BuddyState, number][] = [
  ['idle', 8_000],
  ['thinking', 6_000],
  ['reading', 6_000],
  ['typing', 6_000],
  ['searching', 6_000],
  ['idle', 8_000],
  ['delegating', 6_000],
  ['hammering', 6_000],
  ['carrying', 6_000],
  ['waving', 6_000],
  ['dizzy', 6_000]
]

/** Música fake: toca e pausa alternando, com tempo de ver o fone sair (5 s depois da pausa). */
export const MUSIC_TOGGLE_MS = 25_000

export function startMock(
  onUsage: (u: UsageSnapshot) => void,
  onState: (s: BuddyState) => void,
  onMedia: (s: MediaStatus) => void
): () => void {
  let i = 0
  let stateTimer: ReturnType<typeof setTimeout>
  const next = (): void => {
    const [state, ms] = CYCLE[i++ % CYCLE.length]
    onState(state)
    stateTimer = setTimeout(next, ms)
  }
  onUsage(mockUsage(Date.now()))
  next()
  const usageTimer = setInterval(() => onUsage(mockUsage(Date.now())), 2_000)
  let playing = true
  onMedia('playing')
  const musicTimer = setInterval(() => onMedia((playing = !playing) ? 'playing' : 'paused'), MUSIC_TOGGLE_MS)
  return () => {
    clearInterval(musicTimer)
    clearInterval(usageTimer)
    clearTimeout(stateTimer)
  }
}
