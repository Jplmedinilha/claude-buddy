import { describe, expect, it } from 'vitest'
import {
  BLOCKS_KEEP_MS,
  BLOCKS_WINDOW_MS,
  DEFAULT_GUARD,
  GUARD_KINDS,
  GUARD_TEST_MAX,
  guardMissing,
  parseGuard,
  parseGuardTest,
  readBlocks
} from './guard'

describe('readBlocks', () => {
  const now = 100 * 86_400_000
  const line = (ago: number, kinds: string[]): string => JSON.stringify({ at: now - ago, kinds })

  it('conta os bloqueios da semana e cada tipo, e ignora linha estranha', () => {
    const raw = [line(1000, ['cpf', 'email']), line(2000, ['cpf']), 'quebrado', '{"at":"ontem"}', '', line(3000, ['rg'])].join('\n')
    const r = readBlocks(raw, now)
    expect(r.week).toEqual({ total: 3, kinds: { cpf: 2, email: 1 } })
    expect(r.keep).toHaveLength(3)
    expect(r.pruned).toBe(true)
  })

  it('o que passou de 7 dias fica fora da conta; o que passou de 30 dias é apagado', () => {
    const old = line(BLOCKS_WINDOW_MS + 1, ['card'])
    const ancient = line(BLOCKS_KEEP_MS + 1, ['card'])
    const r = readBlocks(`${old}\n${ancient}\n`, now)
    expect(r.week).toEqual({ total: 0, kinds: {} })
    expect(r.keep).toEqual([old])
    expect(r.pruned).toBe(true)
  })

  it('registro vazio ou em dia não precisa ser regravado', () => {
    expect(readBlocks('', now)).toEqual({ week: { total: 0, kinds: {} }, keep: [], pruned: false })
    expect(readBlocks(`${line(1, ['phone'])}\n`, now).pruned).toBe(false)
  })
})

describe('parseGuard', () => {
  it('aceita a preferência inteira e põe os tipos na ordem da tela', () => {
    expect(parseGuard({ enabled: true, kinds: ['email', 'cpf'] })).toEqual({ enabled: true, kinds: ['cpf', 'email'] })
    expect(parseGuard(DEFAULT_GUARD)).toEqual(DEFAULT_GUARD)
  })
  it('descarta tipo desconhecido ou repetido', () => {
    expect(parseGuard({ enabled: false, kinds: ['rg', 'card', 'card'] })).toEqual({ enabled: false, kinds: ['card'] })
  })
  it('recusa o que não tem o formato', () => {
    expect(parseGuard(null)).toBeNull()
    expect(parseGuard('on')).toBeNull()
    expect(parseGuard({ enabled: 'sim', kinds: [] })).toBeNull()
    expect(parseGuard({ enabled: true })).toBeNull()
  })
  it('guardMissing: com o filtro ligado, as contas sem ele; desligado, nenhuma', () => {
    const list = [
      { dir: 'C:/a/.claude', label: '.claude', installed: true },
      { dir: 'C:/a/.claude-x', label: '.claude-x', installed: false }
    ]
    expect(guardMissing(true, list).map((a) => a.label)).toEqual(['.claude-x'])
    expect(guardMissing(false, list)).toEqual([])
  })
  it('parseGuardTest aceita só texto até o limite', () => {
    expect(parseGuardTest('cpf 123')).toBe('cpf 123')
    expect(parseGuardTest('x'.repeat(GUARD_TEST_MAX + 1))).toBeNull()
    expect(parseGuardTest(42)).toBeNull()
  })
  it('começa ligado, procurando todos os tipos', () => {
    expect(DEFAULT_GUARD).toEqual({ enabled: true, kinds: [...GUARD_KINDS] })
  })
})
