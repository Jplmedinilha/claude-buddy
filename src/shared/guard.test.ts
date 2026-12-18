import { describe, expect, it } from 'vitest'
import {
  BLOCKS_KEEP_MS,
  BLOCKS_WINDOW_MS,
  DEFAULT_GUARD,
  GUARD_GROUPS,
  GUARD_KINDS,
  GUARD_TEST_MAX,
  LEGACY_GUARD_KINDS,
  guardMissing,
  parseGuard,
  parseGuardTest,
  readBlocks,
  withNewKinds
} from './guard'

describe('readBlocks', () => {
  const now = 100 * 86_400_000
  const line = (ago: number, kinds: string[]): string => JSON.stringify({ at: now - ago, kinds })

  it('conta os bloqueios da semana e cada tipo, e ignora linha estranha', () => {
    const raw = [line(1000, ['cpf', 'email']), line(2000, ['cpf']), 'quebrado', '{"at":"ontem"}', '', line(3000, ['rg'])].join('\n')
    const r = readBlocks(raw, now)
    expect(r.week).toEqual({ total: 3, kinds: { cpf: 2, email: 1, rg: 1 }, reviewed: 0 })
    expect(r.keep).toHaveLength(3)
    expect(r.pruned).toBe(true)
  })

  it('o que passou de 7 dias fica fora da conta; o que passou de 30 dias é apagado', () => {
    const old = line(BLOCKS_WINDOW_MS + 1, ['card'])
    const ancient = line(BLOCKS_KEEP_MS + 1, ['card'])
    const r = readBlocks(`${old}\n${ancient}\n`, now)
    expect(r.week).toEqual({ total: 0, kinds: {}, reviewed: 0 })
    expect(r.keep).toEqual([old])
    expect(r.pruned).toBe(true)
  })

  it('registro vazio ou em dia não precisa ser regravado', () => {
    expect(readBlocks('', now)).toEqual({ week: { total: 0, kinds: {}, reviewed: 0 }, keep: [], pruned: false })
    expect(readBlocks(`${line(1, ['phone'])}\n`, now).pruned).toBe(false)
  })
})

describe('parseGuard', () => {
  const rest = { files: true, mode: 'context', redact: true, review: true }
  it('aceita a preferência inteira e põe os tipos na ordem da tela', () => {
    expect(parseGuard({ enabled: true, kinds: ['email', 'cpf'], files: false, mode: 'strict', redact: false, review: false })).toEqual({
      enabled: true,
      kinds: ['cpf', 'email'],
      files: false,
      mode: 'strict',
      redact: false,
      review: false
    })
    expect(parseGuard(DEFAULT_GUARD)).toEqual(DEFAULT_GUARD)
  })
  it('descarta tipo desconhecido ou repetido', () => {
    expect(parseGuard({ enabled: false, kinds: ['xyz', 'card', 'card'] })).toEqual({ enabled: false, kinds: ['card'], ...rest })
  })
  it('salva por uma versão anterior: sem modo vira com contexto, sem cópia e sem revisão vira ligado', () => {
    expect(parseGuard({ enabled: true, kinds: ['cpf'] })).toEqual({ enabled: true, kinds: ['cpf'], ...rest })
    expect(parseGuard({ enabled: true, kinds: ['cpf'], files: false })?.files).toBe(false)
  })
  it('recusa o que não tem o formato', () => {
    expect(parseGuard(null)).toBeNull()
    expect(parseGuard('on')).toBeNull()
    expect(parseGuard({ enabled: 'sim', kinds: [] })).toBeNull()
    expect(parseGuard({ enabled: true })).toBeNull()
    expect(parseGuard({ enabled: true, kinds: [], files: 'sim' })).toBeNull()
    expect(parseGuard({ enabled: true, kinds: [], mode: 'paranoico' })).toBeNull()
    expect(parseGuard({ enabled: true, kinds: [], redact: 1 })).toBeNull()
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
  it('começa ligado, procurando todos os tipos menos o nome, com contexto, as duas saídas e os arquivos sensíveis', () => {
    expect(DEFAULT_GUARD).toEqual({ enabled: true, kinds: GUARD_KINDS.filter((k) => k !== 'name'), ...rest })
  })
  it('os grupos da tela cobrem cada tipo uma vez, na ordem de GUARD_KINDS', () => {
    expect([...GUARD_GROUPS.personal, ...GUARD_GROUPS.sensitive, ...GUARD_GROUPS.minors]).toEqual([...GUARD_KINDS])
  })
})

describe('withNewKinds (migração de quem salvou antes)', () => {
  const base = { enabled: true, files: true, mode: 'context' as const, redact: true, review: true }
  /** O que a tela da 0.7.x mostrava. */
  const SEEN_07 = ['cpf', 'cnpj', 'card', 'email', 'phone', 'secret']
  const NEW_08 = GUARD_KINDS.filter((k) => !SEEN_07.includes(k))
  it('vindo da 0.7.x: os tipos novos entram ligados, menos o nome; o que a pessoa desmarcou continua desmarcado', () => {
    const kinds = withNewKinds({ ...base, kinds: ['cpf', 'card', 'secret'] }, SEEN_07).kinds
    expect(kinds).toEqual(GUARD_KINDS.filter((k) => ['cpf', 'card', 'secret'].includes(k) || (NEW_08.includes(k) && k !== 'name')))
    expect(kinds).not.toContain('email')
    expect(kinds).not.toContain('name')
    expect(kinds).toContain('health')
  })
  it('vindo da 0.6.x (sem `seen`): também ganha CNPJ e segredos', () => {
    const kinds = withNewKinds({ ...base, kinds: ['cpf', 'card'] }, undefined).kinds
    expect(kinds).toContain('cnpj')
    expect(kinds).toContain('secret')
    expect(kinds).toContain('rg')
    expect(kinds).not.toContain('email')
    expect(kinds).not.toContain('name')
  })
  it('com `seen` atual, não liga nada: o que está desmarcado foi escolha da pessoa', () => {
    const prefs = { ...base, kinds: ['cpf' as const], files: false }
    expect(withNewKinds(prefs, [...GUARD_KINDS])).toEqual(prefs)
  })
  it('não liga o filtro desligado, só os tipos', () => {
    const r = withNewKinds({ ...base, enabled: false, kinds: [] }, LEGACY_GUARD_KINDS)
    expect(r.enabled).toBe(false)
    expect(r.kinds).toEqual(DEFAULT_GUARD.kinds.filter((k) => !LEGACY_GUARD_KINDS.includes(k)))
  })
  it('o nome ligado por quem já o tinha continua ligado', () => {
    expect(withNewKinds({ ...base, kinds: ['name'] }, [...GUARD_KINDS]).kinds).toEqual(['name'])
  })
})

describe('readBlocks: arquivo sensível', () => {
  it('conta a leitura barrada de arquivo como `file`', () => {
    const now = 50 * 86_400_000
    expect(readBlocks(JSON.stringify({ at: now - 1, kinds: ['file'] }), now).week).toEqual({ total: 1, kinds: { file: 1 }, reviewed: 0 })
  })
})

describe('readBlocks: liberações pelo "eu revisei"', () => {
  it('num registro misturado (0.7 e 0.8), conta as liberações à parte, fora dos bloqueios', () => {
    const now = 50 * 86_400_000
    const raw = [
      JSON.stringify({ at: now - 3, kinds: ['cpf'] }),
      JSON.stringify({ at: now - 2, kinds: ['cpf', 'health'], action: 'reviewed' }),
      JSON.stringify({ at: now - 1, kinds: ['health'] }),
      JSON.stringify({ at: now - 1, kinds: ['cpf'], action: 'algo-novo' })
    ].join('\n')
    const r = readBlocks(raw, now)
    expect(r.week).toEqual({ total: 2, kinds: { cpf: 1, health: 1 }, reviewed: 1 })
    expect(r.keep).toHaveLength(4)
  })
})
