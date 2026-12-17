import { describe, expect, it } from 'vitest'
import { clockTime, realDelay, REAL_CLOCK } from './clock'

const at = (y: number, mo: number, d: number, h = 0, mi = 0): number => new Date(y, mo, d, h, mi).getTime()

describe('relógio do expediente', () => {
  it('sem nada forçado, é o relógio de verdade', () => {
    const real = at(2026, 11, 16, 10, 30)
    expect(clockTime(real, REAL_CLOCK)).toBe(real)
    expect(realDelay(real + 60_000, real, REAL_CLOCK)).toBe(60_000)
    expect(realDelay(real - 60_000, real, REAL_CLOCK)).toBe(0)
  })

  it('forçar horário soma o deslocamento', () => {
    const real = at(2026, 11, 16, 10, 30)
    expect(clockTime(real, { offsetMs: 3_600_000, weekday: null })).toBe(at(2026, 11, 16, 11, 30))
  })

  it('forçar dia da semana leva ao próximo dia com esse número, na mesma hora', () => {
    // 16/12/2026 é uma quarta-feira.
    const real = at(2026, 11, 16, 16, 55)
    const friday = new Date(clockTime(real, { offsetMs: 0, weekday: 5 }))
    expect(friday.getDay()).toBe(5)
    expect([friday.getDate(), friday.getHours(), friday.getMinutes()]).toEqual([18, 16, 55])
    expect(new Date(clockTime(real, { offsetMs: 0, weekday: 3 })).getDate()).toBe(16)
  })

  it('o relógio acelerado anda mais rápido, e o tempo de espera de verdade encolhe junto', () => {
    const fast = { realStart: 1_000, virtualStart: at(2026, 11, 16, 7, 30), speed: 60 }
    const o = { fast, offsetMs: 0, weekday: null }
    expect(clockTime(1_000 + 60_000, o)).toBe(at(2026, 11, 16, 8, 30))
    expect(realDelay(at(2026, 11, 16, 9, 30), 1_000 + 60_000, o)).toBe(60_000)
  })
})
