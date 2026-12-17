/**
 * O expediente: a barra verde que enche da entrada até a saída, os marcos com fogos e a hora extra. Lógica pura, no
 * horário local do computador (sem fuso): os minutos vêm de `getHours() * 60 + getMinutes()`.
 */

/** Minutos desde a meia-noite (0 a 1439), no horário local. */
export type Minute = number

export interface Workday {
  /** Desligado por padrão: o app é distribuído para gente com outros horários. */
  enabled: boolean
  start: Minute
  end: Minute
  /** 0 = domingo … 6 = sábado. */
  days: number[]
  lunch: { enabled: boolean; start: Minute; end: Minute }
  fireworks: boolean
  /** Os bonecos comemoram nos marcos. Independe dos fogos. */
  celebrate: boolean
  /** Bonecos cansados e barra laranja fora do horário (e o dia todo nos dias fora de `days`). */
  overtime: boolean
}

export const DEFAULT_WORKDAY: Workday = {
  enabled: false,
  start: 480,
  end: 1020,
  days: [1, 2, 3, 4, 5],
  lunch: { enabled: true, start: 720, end: 780 },
  fireworks: true,
  celebrate: true,
  overtime: true
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
/** Um minuto do dia válido: inteiro de 0 a 1439. */
export const isMinute = (v: unknown): v is Minute => typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= 1439

/** Por que um expediente é inválido (a tela mostra embaixo do campo). `null` = válido. */
export type WorkdayError = 'type' | 'order' | 'days' | 'lunch'

/** Confere o expediente inteiro (os campos dependem uns dos outros). */
export function workdayError(w: Workday): WorkdayError | null {
  if (![w.start, w.end, w.lunch.start, w.lunch.end].every(isMinute)) return 'type'
  if (w.start >= w.end) return 'order'
  if (w.days.length === 0 || new Set(w.days).size !== w.days.length || !w.days.every((d) => Number.isInteger(d) && d >= 0 && d <= 6))
    return 'days'
  if (w.lunch.enabled && !(w.start < w.lunch.start && w.lunch.start < w.lunch.end && w.lunch.end < w.end)) return 'lunch'
  return null
}

/**
 * O expediente vindo de fora (arquivo ou tela), conferido por inteiro. Tipo errado, saída antes da entrada, dias vazios
 * ou repetidos e almoço fora do expediente viram `null`.
 */
export function parseWorkday(raw: unknown): Workday | null {
  if (!isObject(raw) || !isObject(raw.lunch) || !Array.isArray(raw.days)) return null
  const { enabled, start, end, days, lunch, fireworks, celebrate, overtime } = raw
  const bools = [enabled, lunch.enabled, fireworks, celebrate, overtime]
  if (!bools.every((b) => typeof b === 'boolean')) return null
  if (![start, end, lunch.start, lunch.end].every(isMinute)) return null
  if (!days.every((d) => typeof d === 'number')) return null
  const w: Workday = {
    enabled: enabled as boolean,
    start: start as number,
    end: end as number,
    days: [...(days as number[])].sort((a, b) => a - b),
    lunch: { enabled: lunch.enabled as boolean, start: lunch.start as number, end: lunch.end as number },
    fireworks: fireworks as boolean,
    celebrate: celebrate as boolean,
    overtime: overtime as boolean
  }
  return workdayError(w) ? null : w
}

/** O minuto do dia de um horário, no relógio local. */
export const minuteOf = (d: Date): Minute => d.getHours() * 60 + d.getMinutes()

/** "08:00" ↔ 480. */
export const formatMinute = (m: Minute): string => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`
export function parseMinute(text: string): Minute | null {
  const match = /^(\d{1,2}):(\d{2})$/.exec(text)
  if (!match) return null
  const m = Number(match[1]) * 60 + Number(match[2])
  return Number(match[1]) < 24 && Number(match[2]) < 60 ? m : null
}

export type Phase = 'off' | 'rest' | 'before' | 'work' | 'lunch' | 'done' | 'after'
/** Por quanto tempo depois da saída a barra ainda diz "hora de ir embora!". */
export const DONE_MIN = 30

const workingDay = (d: Date, w: Workday): boolean => w.days.includes(d.getDay())

/** Em que parte do dia estamos e quanto da barra já encheu (linear no relógio, da entrada à saída; o almoço conta). */
export function dayProgress(now: Date, w: Workday): { phase: Phase; ratio: number } {
  if (!w.enabled) return { phase: 'off', ratio: 0 }
  if (!workingDay(now, w)) return { phase: 'rest', ratio: 0 }
  const m = minuteOf(now)
  const ratio = Math.min(1, Math.max(0, (m - w.start) / (w.end - w.start)))
  if (m < w.start) return { phase: 'before', ratio }
  if (m < w.end) return { phase: w.lunch.enabled && m >= w.lunch.start && m < w.lunch.end ? 'lunch' : 'work', ratio }
  return { phase: m < w.end + DONE_MIN ? 'done' : 'after', ratio }
}

/** Fora do horário com a hora extra ligada: antes da entrada, depois da saída (+30 min) e o dia todo fora de `days`. */
export const inOvertimeWindow = (phase: Phase, w: Workday): boolean =>
  w.enabled && w.overtime && (phase === 'rest' || phase === 'before' || phase === 'after')

// ---------- marcos ----------

export const SHOW_LEVELS = ['small', 'medium', 'big', 'finale'] as const
/** O tamanho do show de fogos (e de quanto tempo dura a comemoração). */
export type ShowLevel = (typeof SHOW_LEVELS)[number]
export const SHOW_RANK: Record<ShowLevel, number> = { small: 0, medium: 1, big: 2, finale: 3 }
/** Quanto dura cada show. */
export const SHOW_MS: Record<ShowLevel, number> = { small: 8_000, medium: 15_000, big: 30_000, finale: 60_000 }

export interface Milestone {
  at: Minute
  level: ShowLevel
  /** Quanto dura este show (o pequeno da saída − 60 min dura mais que o do almoço − 5 min). */
  ms: number
}

/** Um marco só dispara até 90 s depois do horário: quem abre o app atrasado não vê show velho. */
export const SHOW_WINDOW_MS = 90_000

/** Os marcos do dia, em ordem: almoço − 5 min, almoço, saída − 60, − 15, − 5 e a saída. */
export function milestones(w: Workday): Milestone[] {
  if (!w.enabled || !(w.fireworks || w.celebrate)) return []
  const all: Milestone[] = []
  if (w.lunch.enabled) {
    all.push({ at: w.lunch.start - 5, level: 'small', ms: 8_000 }, { at: w.lunch.start, level: 'medium', ms: 15_000 })
  }
  all.push(
    { at: w.end - 60, level: 'small', ms: 10_000 },
    { at: w.end - 15, level: 'medium', ms: 20_000 },
    { at: w.end - 5, level: 'big', ms: 30_000 },
    { at: w.end, level: 'finale', ms: 60_000 }
  )
  const out: Milestone[] = []
  // Dia curto: marco antes da entrada não existe. No mesmo minuto, fica o maior.
  for (const m of all.filter((x) => x.at >= w.start).sort((a, b) => a.at - b.at || SHOW_RANK[b.level] - SHOW_RANK[a.level])) {
    if (out.at(-1)?.at !== m.at) out.push(m)
  }
  return out
}

/** Epoch ms de um minuto do dia de `d`. */
const atMinute = (d: Date, m: Minute): number => new Date(d.getFullYear(), d.getMonth(), d.getDate(), Math.floor(m / 60), m % 60).getTime()

/** O show que vale agora (até 90 s depois do horário do marco), num dia de trabalho. `null` = nenhum. */
export function showAt(now: Date, w: Workday): (Milestone & { startsAt: number }) | null {
  if (!workingDay(now, w)) return null
  const t = now.getTime()
  for (const m of milestones(w)) {
    const startsAt = atMinute(now, m.at)
    if (t >= startsAt && t - startsAt <= SHOW_WINDOW_MS) return { ...m, startsAt }
  }
  return null
}

/** Epoch ms do próximo marco a partir de `now` (hoje ou num dos próximos 7 dias). `null` = nenhum marco. */
export function nextMilestone(now: Date, w: Workday): { at: number; level: ShowLevel } | null {
  const list = milestones(w)
  if (list.length === 0) return null
  for (let add = 0; add <= 7; add++) {
    const day = new Date(now.getFullYear(), now.getMonth(), now.getDate() + add)
    if (!workingDay(day, w)) continue
    for (const m of list) {
      const at = atMinute(day, m.at)
      if (at > now.getTime()) return { at, level: m.level }
    }
  }
  return null
}

/** Um show novo substitui o atual só se for maior. */
export const beats = (next: ShowLevel, current: ShowLevel | null): boolean => !current || SHOW_RANK[next] > SHOW_RANK[current]

// ---------- texto da barra ----------

/** O que a barra diz, sem o idioma (o `strings(lang).workday` monta o texto). `null` = a barra não aparece. */
export type DayLabel =
  | { kind: 'left'; minutes: number; end: Minute }
  | { kind: 'lunchIn'; minutes: number }
  | { kind: 'lunch'; until: Minute }
  | { kind: 'done' }
  | { kind: 'overtime'; minutes: number; weekend: boolean }

/**
 * A barra de agora. Fora do horário, ela só aparece com atividade (`active`: algum boneco com evento nos últimos
 * 10 min), e o contador vem de `overtimeSince` (veja `trackOvertime`).
 */
export function dayLabel(now: Date, w: Workday, overtimeSince: number | null, active: boolean): DayLabel | null {
  const { phase } = dayProgress(now, w)
  const m = minuteOf(now)
  switch (phase) {
    case 'work':
      if (w.lunch.enabled && m < w.lunch.start && w.lunch.start - m <= 60) return { kind: 'lunchIn', minutes: w.lunch.start - m }
      return { kind: 'left', minutes: w.end - m, end: w.end }
    case 'lunch':
      return { kind: 'lunch', until: w.lunch.end }
    case 'done':
      return { kind: 'done' }
    case 'off':
      return null
  }
  if (!inOvertimeWindow(phase, w) || !active || overtimeSince === null) return null
  return { kind: 'overtime', minutes: Math.max(0, Math.floor((now.getTime() - overtimeSince) / 60_000)), weekend: phase === 'rest' }
}

/** Sem evento há mais que isso, o boneco não conta como ativo (nem cansado). */
export const ACTIVE_MS = 10 * 60_000

/**
 * Desde quando conta a hora extra: a primeira atividade vista neste período, no dia. Sai do período (entrou no
 * expediente) ou virou o dia: zera. Reabrir o app também zera (conta a partir da primeira atividade depois de abrir).
 */
export function trackOvertime(prev: number | null, now: Date, inWindow: boolean, active: boolean): number | null {
  if (!inWindow) return null
  if (prev !== null && new Date(prev).toDateString() === now.toDateString()) return prev
  return active ? now.getTime() : null
}

/** "2h15", "45 min". */
export const duration = (min: number): string => (min < 60 ? `${min} min` : `${Math.floor(min / 60)}h${String(min % 60).padStart(2, '0')}`)
