import { describe, expect, it } from 'vitest'
import { ResetWatch, sessionReset, usageMood } from './mood'
import type { UsageSnapshot } from './types'

const snap = (five: number | null, resetsAt = '2026-12-16T15:00:00Z', week = 10): UsageSnapshot => ({
  status: 'ok',
  updatedAt: 1,
  fiveHour: { utilization: five, resetsAt },
  sevenDay: { utilization: week, resetsAt: '2026-12-20T00:00:00Z' }
})
const LATER = '2026-12-16T20:00:00Z'

describe('usageMood', () => {
  it('calmo até o alerta, suor acima dele e pânico a partir de 95%', () => {
    expect(usageMood(snap(80), 80)).toBe('calm')
    expect(usageMood(snap(81), 80)).toBe('sweat')
    expect(usageMood(snap(94.9), 80)).toBe('sweat')
    expect(usageMood(snap(95), 80)).toBe('panic')
  })
  it('vale o maior entre sessão e semana', () => {
    expect(usageMood(snap(10, undefined, 96), 80)).toBe('panic')
  })
  it('sem dados novos, mantém o último', () => {
    expect(usageMood({ ...snap(10), status: 'error' }, 80, 'panic')).toBe('panic')
    expect(usageMood({ status: 'loading', fiveHour: null, sevenDay: null, updatedAt: null }, 80, 'sweat')).toBe('sweat')
  })
})

describe('sessionReset', () => {
  it('dispara: estava em 50%+, o reset foi para mais tarde e caiu 30 pontos', () => {
    expect(sessionReset(snap(70), snap(5, LATER))).toBe(true)
  })
  it.each([
    ['estava abaixo de 50%', snap(40), snap(2, LATER)],
    ['o reset não mudou', snap(70), snap(5)],
    ['caiu pouco', snap(70), snap(45, LATER)],
    ['sem dados antes', null, snap(5, LATER)]
  ])('não dispara: %s', (_why, prev, next) => {
    expect(sessionReset(prev, next)).toBe(false)
  })
})

describe('ResetWatch', () => {
  it('o primeiro dado só é guardado', () => {
    const w = new ResetWatch()
    expect(w.next(snap(5, LATER))).toBe(false)
  })
  it('depois de um loading (troca de conta), também', () => {
    const w = new ResetWatch()
    w.next(snap(70))
    expect(w.next({ status: 'loading', fiveHour: null, sevenDay: null, updatedAt: null })).toBe(false)
    expect(w.next(snap(5, LATER))).toBe(false)
  })
  it('erro no meio não apaga o último ok', () => {
    const w = new ResetWatch()
    w.next(snap(70))
    w.next({ ...snap(70), status: 'error' })
    expect(w.next(snap(5, LATER))).toBe(true)
  })
})
