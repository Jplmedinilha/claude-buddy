import { EventEmitter } from 'node:events'
import type { FastClock } from '../shared/clock'
import type { BuddyState, CrewMember, MediaStatus, MeetingReading, UsageSnapshot } from '../shared/types'
import type { UpdaterLike } from './updater'

const FIVE_H = 5 * 3600_000
const WEEK = 7 * 86_400_000

/** Uma volta da sessão fake: o uso sobe de 20% até 99% (passa pelo suor e pelo pânico) e reseta. */
export const SESSION_CYCLE_MS = 60_000

/** Uso fake: a sessão sobe até o pânico e reseta (o `resetsAt` pula para mais tarde); a semana oscila. */
export function mockUsage(now: number): UsageSnapshot {
  const wave = (periodMs: number, phase = 0): number => (Math.sin(now / periodMs + phase) + 1) / 2
  const lap = Math.floor(now / SESSION_CYCLE_MS)
  const progress = (now % SESSION_CYCLE_MS) / SESSION_CYCLE_MS
  return {
    status: 'ok',
    updatedAt: now,
    fiveHour: {
      utilization: Math.round(20 + 79 * progress),
      resetsAt: new Date((lap + 1) * SESSION_CYCLE_MS + FIVE_H - SESSION_CYCLE_MS).toISOString()
    },
    sevenDay: {
      utilization: Math.round(10 + 50 * wave(20_000, 1)),
      resetsAt: new Date(now - (now % WEEK) + WEEK).toISOString()
    }
  }
}

/** Todos os estados, com tempo para ver cada um; volta ao idle no meio para mostrar levantar e sentar. */
export const CYCLE: Cycle = [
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
  ['dizzy', 6_000],
  ['shredding', 8_000]
]

/** 2ª sessão: chega logo e alterna trabalho e descanso, para dar brinde, toca-aqui e ajuda no computador. */
export const SECOND: Cycle = [
  ['idle', 14_000],
  ['typing', 12_000],
  ['idle', 10_000],
  ['hammering', 10_000],
  ['idle', 12_000],
  ['reading', 8_000]
]

/** 3ª sessão: aparece por um tempo e vai embora, para ver um boneco chegando e saindo. */
export const THIRD: Cycle = [
  ['idle', 20_000],
  ['typing', 10_000],
  ['idle', 15_000],
  ['dizzy', 6_000],
  ['idle', 19_000]
]
const SECOND_FROM_MS = 3_000
const THIRD_EVERY_MS = 140_000
const THIRD_FROM_MS = 25_000
const THIRD_UNTIL_MS = 95_000

type Cycle = [BuddyState, number][]

/** Estado de um ciclo `t` ms depois de começar (ele se repete). */
export function cycleAt(cycle: Cycle, t: number): BuddyState {
  const total = cycle.reduce((sum, [, ms]) => sum + ms, 0)
  let rest = t % total
  for (const [state, ms] of cycle) {
    if (rest < ms) return state
    rest -= ms
  }
  return 'idle'
}

/** As sessões fake `t` ms depois de abrir: a 1ª sempre, a 2ª logo depois, a 3ª vem e vai. */
export function mockCrew(t: number): CrewMember[] {
  const crew: CrewMember[] = [{ slot: 0, state: cycleAt(CYCLE, t) }]
  if (t >= SECOND_FROM_MS) crew.push({ slot: 1, state: cycleAt(SECOND, t - SECOND_FROM_MS) })
  const third = t % THIRD_EVERY_MS
  if (third >= THIRD_FROM_MS && third < THIRD_UNTIL_MS) crew.push({ slot: 2, state: cycleAt(THIRD, third - THIRD_FROM_MS) })
  return crew
}

/** Música fake: toca e pausa alternando, com tempo de ver o fone sair (5 s depois da pausa). */
export const MUSIC_TOGGLE_MS = 25_000

/**
 * Reunião fake: sem reunião → só o microfone → microfone e câmera → acabou. Os 70 s não batem com os 25 s da música,
 * então cada volta mostra uma combinação diferente (o headset tirando o fone, a música voltando depois da reunião…).
 */
export const MEETING_CYCLE: [MeetingReading, number][] = [
  [{ mic: false, cam: false }, 20_000],
  [{ mic: true, cam: false }, 15_000],
  [{ mic: true, cam: true }, 15_000],
  [{ mic: false, cam: false }, 20_000]
]

/** O que o Teams fake está usando `t` ms depois de abrir. */
export function mockMeeting(t: number): MeetingReading {
  const total = MEETING_CYCLE.reduce((sum, [, ms]) => sum + ms, 0)
  let rest = t % total
  for (const [reading, ms] of MEETING_CYCLE) {
    if (rest < ms) return reading
    rest -= ms
  }
  return MEETING_CYCLE[0][0]
}

export function startMock(
  onUsage: (u: UsageSnapshot) => void,
  onCrew: (crew: CrewMember[]) => void,
  onMedia: (s: MediaStatus) => void,
  onMeeting: (r: MeetingReading) => void
): () => void {
  const started = Date.now()
  onUsage(mockUsage(started))
  onCrew(mockCrew(0))
  const crewTimer = setInterval(() => onCrew(mockCrew(Date.now() - started)), 500)
  const usageTimer = setInterval(() => onUsage(mockUsage(Date.now())), 2_000)
  let playing = true
  onMedia('playing')
  const musicTimer = setInterval(() => onMedia((playing = !playing) ? 'playing' : 'paused'), MUSIC_TOGGLE_MS)
  // Como o watcher de verdade: só avisa quando muda.
  let meeting = mockMeeting(0)
  onMeeting(meeting)
  const meetingTimer = setInterval(() => {
    const next = mockMeeting(Date.now() - started)
    if (next === meeting) return
    onMeeting((meeting = next))
  }, 500)
  return () => {
    clearInterval(meetingTimer)
    clearInterval(musicTimer)
    clearInterval(usageTimer)
    clearInterval(crewTimer)
  }
}

/** O relógio do expediente no mock: 1 h do dia a cada minuto, começando às 7:30 de hoje (passa por tudo em ~12 min). */
export const MOCK_CLOCK_SPEED = 60

export function mockWorkdayClock(realStart: number): FastClock {
  const d = new Date(realStart)
  return { realStart, virtualStart: new Date(d.getFullYear(), d.getMonth(), d.getDate(), 7, 30).getTime(), speed: MOCK_CLOCK_SPEED }
}

/** Versão que o updater falso "encontra" no modo mock. */
export const MOCK_VERSION = '9.9.9'

/**
 * Updater falso do modo mock: procura, acha, baixa e fica pronto, para ver os itens da bandeja em `npm run dev:mock` sem
 * publicar nada. "Reiniciar e instalar" só avisa no log.
 */
export function mockUpdater(): UpdaterLike {
  const events = new EventEmitter()
  const later = (ms: number, event: string): void => void setTimeout(() => events.emit(event, { version: MOCK_VERSION }), ms)
  return {
    autoDownload: true,
    autoInstallOnAppQuit: true,
    logger: null,
    on: (event, listener) => events.on(event, listener),
    checkForUpdates: async () => {
      events.emit('checking-for-update')
      await new Promise((r) => setTimeout(r, 1_500))
      events.emit('update-available', { version: MOCK_VERSION })
      later(1_000, 'download-progress')
      later(4_000, 'update-downloaded')
      return { isUpdateAvailable: true, updateInfo: { version: MOCK_VERSION } }
    },
    quitAndInstall: () => console.warn('[updater] mock: aqui o app fecharia e instalaria a versão', MOCK_VERSION)
  }
}
