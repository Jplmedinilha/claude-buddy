import type { MeetingState, UsageSnapshot, UsageWindow } from '../../shared/types'

export const FIVE_H = 5 * 3600_000
export const WEEK = 7 * 86_400_000

const pad = (n: number): string => String(n).padStart(2, '0')
const hhmm = (d: Date): string => `${pad(d.getHours())}:${pad(d.getMinutes())}`
const weekday = new Intl.DateTimeFormat('pt-BR', { weekday: 'short' })

/** Fração (0 a 1) da janela que já passou, a partir do horário do reset. */
export function elapsedFraction(resetsAt: string, durationMs: number, now: number): number | null {
  const end = Date.parse(resetsAt)
  if (Number.isNaN(end)) return null
  return Math.min(1, Math.max(0, 1 - (end - now) / durationMs))
}

/** "às 18:10" se for hoje; "seg. 15:00" se for outro dia. */
function when(d: Date, now: number): string {
  return d.toDateString() === new Date(now).toDateString() ? `às ${hhmm(d)}` : `${weekday.format(d)} ${hhmm(d)}`
}

export function resetLabel(resetsAt: string, now: number): string {
  const d = new Date(resetsAt)
  if (Number.isNaN(d.getTime())) return 'Reset desconhecido'
  return `Reseta ${when(d, now)}`
}

const lowerFirst = (text: string): string => text.charAt(0).toLowerCase() + text.slice(1)

/** Texto do tooltip de uma barra no modo compacto (lá não há título nem porcentagem). */
export function usageDetail(title: string, data: UsageWindow | null, now: number, emptyLabel: string): string {
  if (data?.utilization == null) return `${title}: ${lowerFirst(emptyLabel)}`
  const pct = `${title}: ${Math.round(data.utilization)}%`
  return data.resetsAt ? `${pct}, ${lowerFirst(resetLabel(data.resetsAt, now))}` : pct
}

export function sessionNowLabel(fraction: number): string {
  const min = Math.round(fraction * 300)
  return min < 60 ? `Agora: ${min} min de 5 h` : `Agora: ${Math.floor(min / 60)} h ${min % 60} min de 5 h`
}

export function weekNowLabel(fraction: number): string {
  return `Agora: dia ${Math.min(7, Math.floor(fraction * 7) + 1)} de 7`
}

export const isHigh = (pct: number): boolean => pct > 80

/** Duas consultas de 90 s sem sucesso: aí os números já podem estar velhos. */
export const STALE_AFTER_MS = 2 * 90_000

export type UsageNotice = { kind: 'replace'; title: string; text: string } | { kind: 'note'; text: string }

const PROBLEMS = {
  'no-token': { title: 'Sem login do Claude Code', text: 'Entre no Claude Code para ver seu uso aqui.', note: 'Sem login' },
  auth: { title: 'Login expirado', text: 'Abra o Claude Code para renovar o login.', note: 'Login expirado' },
  error: { title: 'Sem conexão com o Claude', text: 'Tentando de novo em instantes.', note: 'Desatualizado' }
} as const

/**
 * O que o card precisa dizer além das barras. Sem dados: a mensagem ocupa o card.
 * Com dados antigos: uma nota pequena (no erro de rede, só depois de 2 consultas falhando).
 */
export function usageNotice(usage: UsageSnapshot, now: number): UsageNotice | null {
  if (usage.status === 'ok' || usage.status === 'loading') return null
  const p = PROBLEMS[usage.status]
  if (usage.updatedAt === null) return { kind: 'replace', title: p.title, text: p.text }
  if (usage.status === 'error' && now - usage.updatedAt < STALE_AFTER_MS) return null
  return { kind: 'note', text: `${p.note} · atualizado ${when(new Date(usage.updatedAt), now)}` }
}

/** Junta o nome da conta a um texto do card (tooltip, leitor de tela). Com uma conta só, não muda nada. */
export const withAccount = (text: string, account: string | undefined): string => (account ? `${text} · conta ${account}` : text)

/** Texto da luz "no ar" (tooltip e leitor de tela). Nada da reunião em si: só se está nela e se a câmera está ligada. */
export function meetingLabel(m: MeetingState): string {
  return m.camera ? 'Em reunião no Teams · câmera ligada' : 'Em reunião no Teams'
}
