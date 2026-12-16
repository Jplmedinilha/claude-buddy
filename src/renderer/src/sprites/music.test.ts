import { describe, expect, it } from 'vitest'
import { grooveOffset, noteAt, phonesPose } from './music'

describe('phonesPose', () => {
  it('pôr o fone: desce de cima até a cabeça', () => {
    expect(phonesPose(true, 1000, 1000)).toBe('high')
    expect(phonesPose(true, 1000, 1300)).toBe('low')
    expect(phonesPose(true, 1000, 1500)).toBe('on')
  })
  it('tirar o fone: sobe e some', () => {
    expect(phonesPose(false, 1000, 1000)).toBe('low')
    expect(phonesPose(false, 1000, 1300)).toBe('high')
    expect(phonesPose(false, 1000, 1500)).toBe('off')
  })
  it('sem troca registrada (app abriu com música tocando), já está na pose final', () => {
    expect(phonesPose(true, -Infinity, 0)).toBe('on')
    expect(phonesPose(false, -Infinity, 0)).toBe('off')
  })
})

describe('grooveOffset', () => {
  it('balança de um lado para o outro em 1 s, no máximo 1 px', () => {
    const seen = new Set<string>()
    for (let t = 0; t < 1000; t += 50) {
      const { dx, dy } = grooveOffset(t)
      expect(Math.abs(dx)).toBeLessThanOrEqual(1)
      expect(Math.abs(dy)).toBeLessThanOrEqual(1)
      seen.add(`${dx},${dy}`)
    }
    expect(seen.size).toBeGreaterThanOrEqual(3)
    expect(grooveOffset(1000)).toEqual(grooveOffset(0))
  })
})

describe('noteAt', () => {
  it('a nota sobe enquanto vive e some antes da próxima', () => {
    const a = noteAt(0)
    const b = noteAt(800)
    expect(a).not.toBeNull()
    expect(b!.y).toBeLessThan(a!.y)
    expect(noteAt(1300)).toBeNull()
  })
  it('alterna o lado da cabeça', () => {
    expect(noteAt(1400)!.x).not.toBe(noteAt(0)!.x)
    expect(noteAt(2800)!.x).toBe(noteAt(0)!.x)
  })
})
