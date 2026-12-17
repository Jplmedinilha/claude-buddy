/**
 * O humor dos bonecos pelo uso do plano: suam acima do alerta e entram em pânico perto do limite, e comemoram quando a
 * sessão de 5 h reseta. Lógica pura, no padrão de `alerts.ts`.
 */
import type { UsageSnapshot } from './types'

export type Mood = 'calm' | 'sweat' | 'panic'
/** A partir daqui, pânico: duas gotas e tremor. */
export const PANIC_AT = 95

/** O maior uso entre sessão e semana. `null` sem números. */
function peak(u: UsageSnapshot): number | null {
  const values = [u.fiveHour?.utilization, u.sevenDay?.utilization].filter((v): v is number => typeof v === 'number')
  return values.length > 0 ? Math.max(...values) : null
}

/** O humor com o uso de agora. Sem dados novos (carregando, erro, sem login), fica o último. */
export function usageMood(usage: UsageSnapshot, alertAt: number, last: Mood = 'calm'): Mood {
  if (usage.status !== 'ok') return last
  const pct = peak(usage)
  if (pct === null) return last
  if (pct >= PANIC_AT) return 'panic'
  return pct > alertAt ? 'sweat' : 'calm'
}

/** A sessão só conta como resetada se estava em pelo menos metade e caiu pelo menos isso. */
export const RESET_FROM = 50
export const RESET_DROP = 30

/**
 * A sessão de 5 h acabou de resetar? Os dois snapshots `ok`, a anterior em pelo menos 50%, o reset mudou para mais tarde e
 * o uso caiu pelo menos 30 pontos. `prev` é o último snapshot `ok` guardado; depois de abrir ou de um `loading` (troca de
 * conta), ele é `null` e o primeiro dado só é guardado (veja `ResetWatch`).
 */
export function sessionReset(prev: UsageSnapshot | null, next: UsageSnapshot): boolean {
  if (!prev || prev.status !== 'ok' || next.status !== 'ok') return false
  const a = prev.fiveHour
  const b = next.fiveHour
  if (a?.utilization == null || b?.utilization == null || !a.resetsAt || !b.resetsAt) return false
  return a.utilization >= RESET_FROM && Date.parse(b.resetsAt) > Date.parse(a.resetsAt) && a.utilization - b.utilization >= RESET_DROP
}

/** Guarda o último snapshot `ok` e avisa quando a sessão resetou. Um `loading` (abriu ou trocou de conta) esquece tudo. */
export class ResetWatch {
  private last: UsageSnapshot | null = null

  /** Devolve `true` quando este snapshot é o reset da sessão. */
  next(u: UsageSnapshot): boolean {
    if (u.status === 'loading') {
      this.last = null
      return false
    }
    if (u.status !== 'ok') return false
    const fired = sessionReset(this.last, u)
    this.last = u
    return fired
  }
}
