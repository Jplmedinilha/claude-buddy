import { readFileSync, renameSync, writeFileSync } from 'node:fs'
import type { UsageWindow } from '../shared/types'
import { freshMemory, POLL_MS, type PollMemory } from './usage'

/** Pausa maior que isso no arquivo é relógio do Windows trocado ou arquivo estragado: não vale. */
const MAX_PAUSE_MS = 24 * 3600_000

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)

/** A janela guardada, se ainda não resetou: depois do reset, a porcentagem antiga estaria errada, não só velha. */
function savedWindow(raw: unknown, now: number): UsageWindow | null {
  if (!isObject(raw)) return null
  const { utilization, resetsAt } = raw
  if (typeof utilization !== 'number' || !Number.isFinite(utilization) || typeof resetsAt !== 'string') return null
  return Date.parse(resetsAt) > now ? { utilization, resetsAt } : null
}

/**
 * O que o arquivo sabe de cada conta. Os números voltam como `loading` (ou `limited`, na pausa do 429), nunca como `ok`: são
 * antigos e não podem disparar a notificação de alerta nem a festa do reset. Entrada inválida é ignorada.
 */
export function parseUsageCache(json: unknown, now: number): Map<string, PollMemory> {
  const out = new Map<string, PollMemory>()
  if (!isObject(json)) return out
  for (const [key, raw] of Object.entries(json)) {
    if (!isObject(raw)) continue
    const m = freshMemory()
    const { updatedAt, blockedUntil } = raw
    if (typeof updatedAt === 'number' && updatedAt > 0 && updatedAt <= now) {
      const fiveHour = savedWindow(raw.fiveHour, now)
      const sevenDay = savedWindow(raw.sevenDay, now)
      if (fiveHour || sevenDay) m.snap = { status: 'loading', fiveHour, sevenDay, updatedAt }
      // Reabrir o app várias vezes seguidas não vira uma consulta por abertura.
      if (m.snap.updatedAt !== null) m.nextAt = updatedAt + POLL_MS
    }
    if (typeof blockedUntil === 'number' && blockedUntil > now && blockedUntil <= now + MAX_PAUSE_MS) {
      m.blockedUntil = blockedUntil
      m.nextAt = Math.max(m.nextAt, blockedUntil)
      m.snap = { ...m.snap, status: 'limited' }
    }
    out.set(key, m)
  }
  return out
}

/** Só os números, a hora deles e o fim da pausa. O token (`rejectedToken`) nunca vai para o disco. */
export function serializeUsageCache(memories: ReadonlyMap<string, PollMemory>): string {
  const out: Record<string, unknown> = {}
  for (const [key, { snap, blockedUntil }] of memories) {
    if (snap.updatedAt === null && blockedUntil === 0) continue
    out[key] = { fiveHour: snap.fiveHour, sevenDay: snap.sevenDay, updatedAt: snap.updatedAt, blockedUntil }
  }
  return JSON.stringify(out)
}

/** Arquivo ausente ou corrompido: começa do zero. */
export function loadUsageCache(file: string, now = Date.now()): Map<string, PollMemory> {
  try {
    return parseUsageCache(JSON.parse(readFileSync(file, 'utf8')), now)
  } catch {
    return new Map()
  }
}

/** Grava de forma atômica: o Windows pode desligar no meio. Falhar aqui só perde a memória entre uma abertura e outra. */
export function saveUsageCache(file: string, memories: ReadonlyMap<string, PollMemory>): void {
  try {
    writeFileSync(`${file}.tmp`, serializeUsageCache(memories))
    renameSync(`${file}.tmp`, file)
  } catch (err) {
    console.warn('[uso] falha ao guardar os últimos números:', err instanceof Error ? err.message : String(err))
  }
}
