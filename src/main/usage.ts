import { readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import type { UsageSnapshot, UsageWindow } from '../shared/types'

export const USAGE_URL = 'https://api.anthropic.com/api/oauth/usage'
export const POLL_MS = 90_000
export const MAX_BACKOFF_MS = 15 * 60_000
const TIMEOUT_MS = 15_000

/** O login de uma conta do Claude Code (por padrão, `~/.claude`). */
export const credentialsPath = (configDir = join(homedir(), '.claude')): string => join(configDir, '.credentials.json')

/**
 * Lê o token do Claude Code. Relido a cada consulta: quem renova o token é o próprio Claude Code,
 * nunca este app. Qualquer problema (arquivo ausente, corrompido, sem o campo) vira `null`.
 */
export function readToken(file = credentialsPath()): string | null {
  try {
    const token = (JSON.parse(readFileSync(file, 'utf8')) as { claudeAiOauth?: { accessToken?: unknown } } | null)
      ?.claudeAiOauth?.accessToken
    return typeof token === 'string' && token.length > 0 ? token : null
  } catch {
    return null
  }
}

function parseWindow(raw: unknown): UsageWindow | null {
  if (typeof raw !== 'object' || raw === null) return null
  const { utilization, resets_at } = raw as Record<string, unknown>
  return {
    utilization: typeof utilization === 'number' && Number.isFinite(utilization) ? utilization : null,
    resetsAt: typeof resets_at === 'string' && !Number.isNaN(Date.parse(resets_at)) ? resets_at : null
  }
}

/** Só sessão (5 h) e semana. Campo nulo, ausente ou num formato novo vira "sem dados", nunca erro. */
export function parseUsage(json: unknown): Pick<UsageSnapshot, 'fiveHour' | 'sevenDay'> {
  const o = typeof json === 'object' && json !== null && !Array.isArray(json) ? (json as Record<string, unknown>) : {}
  return { fiveHour: parseWindow(o.five_hour), sevenDay: parseWindow(o.seven_day) }
}

export type FetchResult =
  | { kind: 'ok'; usage: Pick<UsageSnapshot, 'fiveHour' | 'sevenDay'> }
  | { kind: 'auth' }
  | { kind: 'error'; retryAfterMs?: number }

/** GET no endpoint de uso. Nunca lança e nunca registra nada (o token está nos cabeçalhos). */
export async function fetchUsage(token: string, fetchImpl: typeof fetch = fetch): Promise<FetchResult> {
  try {
    const res = await fetchImpl(USAGE_URL, {
      headers: { Authorization: `Bearer ${token}`, 'anthropic-beta': 'oauth-2025-04-20' },
      signal: AbortSignal.timeout(TIMEOUT_MS)
    })
    if (res.status === 401) return { kind: 'auth' }
    if (!res.ok) {
      const retryAfter = Number(res.headers.get('retry-after'))
      return retryAfter > 0 ? { kind: 'error', retryAfterMs: retryAfter * 1000 } : { kind: 'error' }
    }
    return { kind: 'ok', usage: parseUsage(await res.json()) }
  } catch {
    return { kind: 'error' }
  }
}

/** Espera depois de `failures` erros seguidos: 90 s, 180 s, 360 s… até 15 min. */
export const backoffMs = (failures: number): number => Math.min(MAX_BACKOFF_MS, POLL_MS * 2 ** failures)

interface PollerDeps {
  onSnapshot: (s: UsageSnapshot) => void
  readToken?: () => string | null
  fetchUsage?: (token: string) => Promise<FetchResult>
}

/**
 * Consulta o uso agora e depois a cada 90 s. Erro de rede/servidor: mantém os últimos dados e
 * espera cada vez mais. Sem token ou 401: avisa e segue no ritmo normal, porque o Claude Code
 * pode renovar o login a qualquer momento e o arquivo é relido a cada consulta.
 */
export function createUsagePoller({ onSnapshot, readToken: read = readToken, fetchUsage: get = fetchUsage }: PollerDeps) {
  let snap: UsageSnapshot = { status: 'loading', fiveHour: null, sevenDay: null, updatedAt: null }
  let failures = 0
  let timer: ReturnType<typeof setTimeout> | undefined
  let running = false
  let stopped = false

  const emit = (next: UsageSnapshot): void => onSnapshot((snap = next))

  async function poll(): Promise<void> {
    if (running || stopped) return
    running = true
    clearTimeout(timer)
    let delay = POLL_MS
    const token = read()
    if (!token) emit({ ...snap, status: 'no-token' })
    else {
      const r = await get(token)
      // Parou no meio da consulta (trocou de conta): a resposta é da conta antiga e não pode aparecer no card.
      if (stopped) return
      if (r.kind === 'ok') {
        failures = 0
        emit({ status: 'ok', ...r.usage, updatedAt: Date.now() })
      } else if (r.kind === 'auth') {
        emit({ ...snap, status: 'auth' })
      } else {
        failures++
        delay = Math.max(backoffMs(failures), r.retryAfterMs ?? 0)
        emit({ ...snap, status: 'error' })
      }
    }
    running = false
    if (!stopped) timer = setTimeout(() => void poll(), delay)
  }

  void poll()
  return {
    refresh: (): void => void poll(),
    stop: (): void => {
      stopped = true
      clearTimeout(timer)
    }
  }
}
