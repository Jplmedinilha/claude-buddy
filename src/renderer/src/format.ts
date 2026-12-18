import { LOCALE, strings, type Lang } from '../../shared/i18n'
import type { MeetingState, UsageSnapshot, UsageWindow } from '../../shared/types'
import { duration, formatMinute, type DayLabel } from '../../shared/workday'

export const FIVE_H = 5 * 3600_000
export const WEEK = 7 * 86_400_000

const pad = (n: number): string => String(n).padStart(2, '0')
const hhmm = (d: Date): string => `${pad(d.getHours())}:${pad(d.getMinutes())}`
const weekdays: Record<Lang, Intl.DateTimeFormat> = {
  pt: new Intl.DateTimeFormat(LOCALE.pt, { weekday: 'short' }),
  en: new Intl.DateTimeFormat(LOCALE.en, { weekday: 'short' })
}

/** Fração (0 a 1) da janela que já passou, a partir do horário do reset. */
export function elapsedFraction(resetsAt: string, durationMs: number, now: number): number | null {
  const end = Date.parse(resetsAt)
  if (Number.isNaN(end)) return null
  return Math.min(1, Math.max(0, 1 - (end - now) / durationMs))
}

/** "às 18:10" se for hoje; "seg. 15:00" se for outro dia. */
function when(d: Date, now: number, lang: Lang): string {
  return d.toDateString() === new Date(now).toDateString() ? strings(lang).todayAt(hhmm(d)) : `${weekdays[lang].format(d)} ${hhmm(d)}`
}

export function resetLabel(resetsAt: string, now: number, lang: Lang = 'pt'): string {
  const d = new Date(resetsAt)
  if (Number.isNaN(d.getTime())) return strings(lang).resetUnknown
  return strings(lang).resets(when(d, now, lang))
}

const lowerFirst = (text: string): string => text.charAt(0).toLowerCase() + text.slice(1)

/** Texto do tooltip de uma barra no modo compacto (lá não há título nem porcentagem). */
export function usageDetail(title: string, data: UsageWindow | null, now: number, emptyLabel: string, lang: Lang = 'pt'): string {
  if (data?.utilization == null) return `${title}: ${lowerFirst(emptyLabel)}`
  const pct = `${title}: ${Math.round(data.utilization)}%`
  return data.resetsAt ? `${pct}, ${lowerFirst(resetLabel(data.resetsAt, now, lang))}` : pct
}

export function sessionNowLabel(fraction: number, lang: Lang = 'pt'): string {
  const min = Math.round(fraction * 300)
  const t = strings(lang)
  return min < 60 ? t.nowMinutes(min) : t.nowHours(Math.floor(min / 60), min % 60)
}

export function weekNowLabel(fraction: number, lang: Lang = 'pt'): string {
  return strings(lang).nowDay(Math.min(7, Math.floor(fraction * 7) + 1))
}

/** A barra fica vermelha acima do alerta escolhido nas configurações. */
export const isHigh = (pct: number, alertAt = 80): boolean => pct > alertAt

/**
 * Números com menos de 10 min ainda valem: o main consulta a cada 2 a 5 min, e um 429 pede uma pausa de minutos. Avisar
 * antes disso mostrava "Desatualizado" a cada falha passageira.
 */
export const STALE_AFTER_MS = 10 * 60_000

export type UsageNotice = { kind: 'replace'; title: string; text: string } | { kind: 'note'; text: string }

/**
 * O que o card precisa dizer além das barras. Sem dados: a mensagem ocupa o card.
 * Com dados antigos: uma nota pequena (no erro de rede, só depois de 2 consultas falhando).
 */
export function usageNotice(usage: UsageSnapshot, now: number, lang: Lang = 'pt'): UsageNotice | null {
  if (usage.status === 'ok' || usage.status === 'loading') return null
  const t = strings(lang)
  const p = t.problems[usage.status]
  // O motivo técnico (código do Chromium ou status HTTP) é o que o suporte precisa para saber o que a rede respondeu.
  const why = (text: string): string => (usage.status === 'error' && usage.failure ? t.withFailure(text, usage.failure) : text)
  if (usage.updatedAt === null) return { kind: 'replace', title: p.title, text: why(p.text) }
  // Uma falha passageira (rede ou pausa pedida) não merece nota enquanto os números ainda são recentes.
  if ((usage.status === 'error' || usage.status === 'limited') && now - usage.updatedAt < STALE_AFTER_MS) return null
  return { kind: 'note', text: why(t.updatedAt(p.note, when(new Date(usage.updatedAt), now, lang))) }
}

/** Junta o nome da conta a um texto do card (tooltip, leitor de tela). Com uma conta só, não muda nada. */
export const withAccount = (text: string, account: string | undefined, lang: Lang = 'pt'): string =>
  account ? strings(lang).withAccount(text, account) : text

/** Texto da luz "no ar" (tooltip e leitor de tela). Nada da reunião em si: só se está nela e se a câmera está ligada. */
export function meetingLabel(m: MeetingState, lang: Lang = 'pt'): string {
  const t = strings(lang)
  return m.camera ? `${t.inMeeting} · ${t.cameraOn}` : t.inMeeting
}

/** O texto da barra do expediente ("faltam 2h15 · 17:00", "almoço em 25 min", "hora extra · 1h20"…). */
export function workdayText(label: DayLabel, lang: Lang = 'pt'): string {
  const t = strings(lang)
  switch (label.kind) {
    case 'left':
      return t.workLeft(duration(label.minutes), formatMinute(label.end))
    case 'lunchIn':
      return t.lunchIn(label.minutes)
    case 'lunch':
      return t.lunchUntil(formatMinute(label.until))
    case 'done':
      return t.timeToGo
    case 'overtime':
      return label.weekend ? t.weekendOvertime(duration(label.minutes)) : t.overtimeFor(duration(label.minutes))
  }
}
