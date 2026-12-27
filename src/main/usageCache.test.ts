import { mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { freshMemory, POLL_MS, type PollMemory } from './usage'
import { loadUsageCache, parseUsageCache, saveUsageCache, serializeUsageCache } from './usageCache'

const NOW = Date.parse('2026-12-27T20:00:00Z')
const HOUR = 3600_000
const at = (ms: number): string => new Date(NOW + ms).toISOString()

const memory = (over: Partial<PollMemory> = {}): PollMemory => ({
  ...freshMemory(),
  snap: {
    status: 'ok',
    fiveHour: { utilization: 37, resetsAt: at(HOUR) },
    sevenDay: { utilization: 13, resetsAt: at(48 * HOUR) },
    updatedAt: NOW - HOUR
  },
  ...over
})
const roundTrip = (m: PollMemory, now = NOW): PollMemory | undefined =>
  parseUsageCache(JSON.parse(serializeUsageCache(new Map([['conta', m]]))), now).get('conta')

describe('memória do uso em disco', () => {
  it('os números voltam com a hora deles, sem se passar por dados novos', () => {
    const m = roundTrip(memory())
    expect(m?.snap).toEqual({ ...memory().snap, status: 'loading' })
    expect(m?.nextAt).toBeLessThan(NOW)
  })
  it('a pausa do 429 continua valendo depois de reabrir', () => {
    expect(roundTrip(memory({ blockedUntil: NOW + 60_000 }))).toMatchObject({
      snap: { status: 'limited', fiveHour: { utilization: 37 } },
      blockedUntil: NOW + 60_000,
      nextAt: NOW + 60_000
    })
  })
  it('a pausa que já acabou não segura a consulta', () => {
    const m = roundTrip(memory({ blockedUntil: NOW - 1 }))
    expect(m?.snap.status).toBe('loading')
    expect(m?.blockedUntil).toBe(0)
  })
  it('reabrir logo depois de uma consulta espera os 2 min dela', () => {
    const m = memory()
    m.snap.updatedAt = NOW - 1_000
    expect(roundTrip(m)?.nextAt).toBe(NOW - 1_000 + POLL_MS)
  })
  it('a janela que resetou com o computador desligado perde o número', () => {
    const m = roundTrip(memory(), NOW + 2 * HOUR)
    expect(m?.snap).toMatchObject({ fiveHour: null, sevenDay: { utilization: 13 } })
    expect(roundTrip(memory(), NOW + 72 * HOUR)?.snap.updatedAt).toBeNull()
  })
  it('nunca grava o token', () => {
    expect(serializeUsageCache(new Map([['conta', memory({ rejectedToken: 'segredo' })]]))).not.toContain('segredo')
  })
  it.each([
    ['null', null],
    ['lista', []],
    ['conta que não é objeto', { conta: 3 }]
  ])('%s: ignora', (_n, json) => expect(parseUsageCache(json, NOW).size).toBe(0))
  it('campos quebrados, hora no futuro e pausa absurda viram uma memória nova', () => {
    const raw = { fiveHour: { utilization: 'x', resetsAt: 1 }, sevenDay: 2, updatedAt: NOW + 1, blockedUntil: NOW + 48 * HOUR }
    expect(parseUsageCache({ conta: raw }, NOW).get('conta')).toEqual(freshMemory())
  })

  describe('arquivo', () => {
    let dir = ''
    beforeEach(() => void (dir = mkdtempSync(join(tmpdir(), 'buddy-uso-'))))
    afterEach(() => rmSync(dir, { recursive: true, force: true }))

    it('grava, lê de volta e não deixa o temporário', () => {
      const file = join(dir, 'uso.json')
      saveUsageCache(file, new Map([['conta', memory()]]))
      expect(loadUsageCache(file, NOW).get('conta')?.snap.fiveHour?.utilization).toBe(37)
      expect(readdirSync(dir)).toEqual(['uso.json'])
    })
    it('ausente ou corrompido: começa do zero', () => {
      const file = join(dir, 'uso.json')
      expect(loadUsageCache(file, NOW).size).toBe(0)
      writeFileSync(file, '{ quebrado')
      expect(loadUsageCache(file, NOW).size).toBe(0)
    })
  })
})
