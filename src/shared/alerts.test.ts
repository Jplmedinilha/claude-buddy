import { describe, expect, it } from 'vitest'
import { usageAlerts, type AlertMemory } from './alerts'
import type { UsageSnapshot } from './types'

const snap = (session: number | null, week: number | null, status: UsageSnapshot['status'] = 'ok'): UsageSnapshot => ({
  status,
  updatedAt: 0,
  fiveHour: { utilization: session, resetsAt: null },
  sevenDay: { utilization: week, resetsAt: null }
})

/** Passa os dados em sequência e devolve o que avisou em cada um. */
function run(alertAt: number, ...snaps: UsageSnapshot[]): string[][] {
  let seen: AlertMemory = null
  return snaps.map((u) => {
    const r = usageAlerts(u, alertAt, seen)
    seen = r.seen
    return r.fire
  })
}

describe('usageAlerts', () => {
  it('avisa uma vez quando a barra passa do alerta, e não repete enquanto ela continua acima', () => {
    expect(run(80, snap(50, 10), snap(81, 10), snap(90, 10), snap(95, 85))).toEqual([[], ['session'], [], ['week']])
  })

  it('abrir o app com a barra já acima não avisa', () => {
    expect(run(80, snap(90, 90), snap(92, 91))).toEqual([[], []])
  })

  it('depois do reset (volta para baixo), pode avisar de novo', () => {
    expect(run(80, snap(50, 10), snap(85, 10), snap(2, 10), snap(85, 10))).toEqual([[], ['session'], [], ['session']])
  })

  it('exatamente no alerta ainda não avisa (a barra só fica vermelha acima dele)', () => {
    expect(run(80, snap(10, 10), snap(80, 10))).toEqual([[], []])
  })

  it('carregando ou com erro, nada muda', () => {
    expect(run(80, snap(10, 10), snap(null, null, 'error'), snap(85, 10))).toEqual([[], [], ['session']])
  })
})
