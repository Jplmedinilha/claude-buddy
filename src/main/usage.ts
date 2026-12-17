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
  /** 429: o endpoint de uso corta poucas consultas seguidas no mesmo token (e pede 5 min de pausa). */
  | { kind: 'limited'; retryAfterMs?: number }
  | { kind: 'error'; retryAfterMs?: number }

/**
 * O fetch usado na consulta. O app passa o `net.fetch` do Electron (a rede do Chromium, com os certificados e o proxy do
 * Windows); o `fetch` do Node, padrão nos testes, falha em rede corporativa que inspeciona o TLS.
 */
export type FetchImpl = (url: string, init: RequestInit) => Promise<Response>

/** GET no endpoint de uso. Nunca lança e nunca registra nada (o token está nos cabeçalhos). */
export async function fetchUsage(token: string, fetchImpl: FetchImpl = fetch): Promise<FetchResult> {
  try {
    const res = await fetchImpl(USAGE_URL, {
      headers: { Authorization: `Bearer ${token}`, 'anthropic-beta': 'oauth-2025-04-20' },
      signal: AbortSignal.timeout(TIMEOUT_MS)
    })
    if (res.status === 401) return { kind: 'auth' }
    if (!res.ok) {
      const kind = res.status === 429 ? 'limited' : 'error'
      const retryAfter = Number(res.headers.get('retry-after'))
      return retryAfter > 0 ? { kind, retryAfterMs: retryAfter * 1000 } : { kind }
    }
    return { kind: 'ok', usage: parseUsage(await res.json()) }
  } catch {
    return { kind: 'error' }
  }
}

/** Espera depois de `failures` erros seguidos: 90 s, 180 s, 360 s… até 15 min. */
export const backoffMs = (failures: number): number => Math.min(MAX_BACKOFF_MS, POLL_MS * 2 ** failures)

/**
 * O que o poller de uma conta deixa para o próximo poller da mesma conta. Trocar de conta e voltar não pode consultar de
 * novo na hora: o endpoint de uso responde 429 depois de poucas consultas seguidas no mesmo token, e cada troca virava
 * uma consulta a mais (o card ficava em "Sem conexão" e a pausa só crescia).
 */
export interface PollMemory {
  /** O último snapshot da conta (com `updatedAt` do último sucesso). */
  snap: UsageSnapshot
  failures: number
  /** Epoch ms da próxima consulta combinada. 0 = pode consultar já. */
  nextAt: number
  /** Epoch ms até quando o servidor pediu pausa (429): nem o "Atualizar agora" consulta antes disso. */
  blockedUntil: number
}

/** A memória de uma conta que nunca foi consultada. */
export const freshMemory = (): PollMemory => ({
  snap: { status: 'loading', fiveHour: null, sevenDay: null, updatedAt: null },
  failures: 0,
  nextAt: 0,
  blockedUntil: 0
})

interface PollerDeps {
  onSnapshot: (s: UsageSnapshot) => void
  readToken?: () => string | null
  fetchUsage?: (token: string) => Promise<FetchResult>
  /** A memória da conta, mudada no lugar: o próximo poller da mesma conta continua dela. */
  memory?: PollMemory
  now?: () => number
}

/**
 * Consulta o uso agora (ou quando a memória da conta mandar) e depois a cada 90 s. Erro de rede/servidor: mantém os
 * últimos dados e espera cada vez mais. 429: respeita a pausa pedida, também no "Atualizar agora". Sem token ou 401:
 * avisa e segue no ritmo normal, porque o Claude Code pode renovar o login a qualquer momento e o arquivo é relido a
 * cada consulta.
 */
export function createUsagePoller({
  onSnapshot,
  readToken: read = readToken,
  fetchUsage: get = fetchUsage,
  memory: m = freshMemory(),
  now = () => Date.now()
}: PollerDeps) {
  let timer: ReturnType<typeof setTimeout> | undefined
  let running = false
  let stopped = false

  // Parado (trocou de conta), o resultado ainda vai para a memória da conta, mas não para o card.
  const emit = (next: UsageSnapshot): void => {
    m.snap = next
    if (!stopped) onSnapshot(next)
  }
  const schedule = (delay: number): void => {
    clearTimeout(timer)
    m.nextAt = now() + delay
    if (!stopped) timer = setTimeout(() => void poll(), delay)
  }

  async function poll(): Promise<void> {
    if (running || stopped) return
    running = true
    clearTimeout(timer)
    let delay = POLL_MS
    const token = read()
    if (!token) emit({ ...m.snap, status: 'no-token' })
    else {
      const r = await get(token)
      if (r.kind === 'ok') {
        m.failures = 0
        emit({ status: 'ok', ...r.usage, updatedAt: now() })
      } else if (r.kind === 'auth') {
        emit({ ...m.snap, status: 'auth' })
      } else {
        m.failures++
        delay = Math.max(backoffMs(m.failures), r.retryAfterMs ?? 0)
        if (r.kind === 'limited') m.blockedUntil = now() + delay
        emit({ ...m.snap, status: r.kind })
      }
    }
    running = false
    schedule(delay)
  }

  // Conta já vista: mostra o que se sabia dela e só consulta quando estava combinado.
  if (m.snap.status !== 'loading') onSnapshot(m.snap)
  const wait = m.nextAt - now()
  if (wait > 0) schedule(wait)
  else void poll()
  return {
    refresh: (): void => {
      if (now() >= m.blockedUntil) void poll()
    },
    stop: (): void => {
      stopped = true
      clearTimeout(timer)
    }
  }
}
