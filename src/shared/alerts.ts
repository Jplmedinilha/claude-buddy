// Quando avisar que o uso passou do alerta: uma notificação por vez que a barra cruza o limite, nunca repetida enquanto ela
// continua acima. Lógica pura: o main mostra a notificação.
import type { UsageSnapshot } from './types'

export type AlertWindow = 'session' | 'week'

/** Quais barras já estão acima do alerta. `null` = ainda não viu nenhum dado (acabou de abrir ou trocou de conta). */
export type AlertMemory = Record<AlertWindow, boolean> | null

const WINDOWS: [AlertWindow, 'fiveHour' | 'sevenDay'][] = [
  ['session', 'fiveHour'],
  ['week', 'sevenDay']
]

/**
 * As barras que acabaram de passar de `alertAt` (%). O primeiro dado só marca o que já estava acima: abrir o app com a
 * sessão em 90% não avisa. Sem dados novos (carregando, erro), nada muda. Quando a barra volta para baixo (reset ou
 * alerta mais alto), ela pode avisar de novo.
 */
export function usageAlerts(
  usage: UsageSnapshot,
  alertAt: number,
  seen: AlertMemory
): { fire: AlertWindow[]; seen: AlertMemory } {
  if (usage.status !== 'ok') return { fire: [], seen }
  const next = { session: false, week: false }
  const fire: AlertWindow[] = []
  for (const [name, key] of WINDOWS) {
    const pct = usage[key]?.utilization
    next[name] = pct != null && pct > alertAt
    if (next[name] && seen && !seen[name]) fire.push(name)
  }
  return { fire, seen: next }
}
