import { readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import type { UsageSnapshot, UsageWindow } from '../shared/types'

export const USAGE_URL = 'https://api.anthropic.com/api/oauth/usage'
/**
 * O uso só muda quando alguém usa o Claude. Com o Claude Code em uso (evento dos hooks há menos de `ACTIVE_WINDOW_MS`),
 * consulta a cada 2 min; parado, a cada 5 min (pega o uso do claude.ai e de outros computadores). O endpoint responde 429
 * depois de poucas consultas seguidas no mesmo token: consultar a cada 90 s, parado ou não, deixava o card desatualizado.
 */
export const POLL_MS = 120_000
export const IDLE_POLL_MS = 5 * 60_000
export const ACTIVE_WINDOW_MS = 10 * 60_000
/** Um evento depois de um tempo parado: consulta logo, mas espera o turno andar um pouco. */
export const NUDGE_DELAY_MS = 15_000
/** 429 sem `retry-after` (ou com 0): a pausa que o servidor costuma pedir. */
export const LIMITED_MS = 5 * 60_000
export const MAX_BACKOFF_MS = 15 * 60_000
/** O vigia só consulta se a consulta combinada atrasou mais que isso (timer perdido ao suspender, por exemplo). */
export const LATE_MS = 30_000
/** Com o token recusado (401), de quanto em quanto tempo relê o arquivo de login à espera do token renovado. */
export const TOKEN_CHECK_MS = 30_000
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
  /**
   * `network`: nenhuma resposta da Anthropic (DNS, proxy, firewall, timeout, 407 do proxy). Só nesse caso vale tentar pelo
   * outro caminho. `detail` é o motivo técnico (`ERR_TUNNEL_CONNECTION_FAILED`, `HTTP 503`), nunca o token nem o corpo.
   */
  | { kind: 'error'; retryAfterMs?: number; network?: boolean; detail?: string }

/**
 * O fetch usado na consulta. O app passa a rede do Chromium (`session.fetch` direto e `net.fetch` pelo proxy, com os
 * certificados do Windows); o `fetch` do Node, padrão nos testes, falha em rede corporativa que inspeciona o TLS
 * (`SELF_SIGNED_CERT_IN_CHAIN`).
 */
export type FetchImpl = (url: string, init: RequestInit) => Promise<Response>

/** O código do erro de rede, curto e sem nada sensível. O Chromium rejeita com `net::ERR_…`; o timeout é um `TimeoutError`. */
export function networkDetail(err: unknown): string {
  if (err instanceof Error && (err.name === 'TimeoutError' || err.name === 'AbortError')) return 'timeout'
  const msg = err instanceof Error ? err.message : String(err)
  return msg.replace(/^net::/, '').replace(/\s+/g, ' ').trim().slice(0, 80) || 'erro de rede'
}

/** GET no endpoint de uso. Nunca lança e nunca registra nada (o token está nos cabeçalhos). */
export async function fetchUsage(token: string, fetchImpl: FetchImpl = fetch): Promise<FetchResult> {
  let res: Response
  try {
    res = await fetchImpl(USAGE_URL, {
      headers: { Authorization: `Bearer ${token}`, 'anthropic-beta': 'oauth-2025-04-20' },
      signal: AbortSignal.timeout(TIMEOUT_MS)
    })
  } catch (err) {
    return { kind: 'error', network: true, detail: networkDetail(err) }
  }
  if (res.status === 401) return { kind: 'auth' }
  // O proxy pediu login e o Chromium não conseguiu entrar sozinho: a Anthropic nem foi consultada.
  if (res.status === 407) return { kind: 'error', network: true, detail: 'HTTP 407' }
  if (!res.ok) {
    const retryAfter = Number(res.headers.get('retry-after'))
    const wait = retryAfter > 0 ? { retryAfterMs: retryAfter * 1000 } : {}
    return res.status === 429 ? { kind: 'limited', ...wait } : { kind: 'error', ...wait, detail: `HTTP ${res.status}` }
  }
  // A Anthropic responde JSON. HTML com 200 é a página de bloqueio do proxy: a API nem foi consultada, vale o outro caminho.
  if (res.headers.get('content-type')?.includes('text/html')) return { kind: 'error', network: true, detail: 'página HTML' }
  try {
    return { kind: 'ok', usage: parseUsage(await res.json()) }
  } catch (err) {
    return { kind: 'error', detail: err instanceof Error && err.name === 'TimeoutError' ? 'timeout' : 'resposta inválida' }
  }
}

/** Por onde a consulta sai: pelo proxy do Windows (como o navegador) ou direto para a Anthropic. */
export type Route = 'system' | 'direct'

/**
 * Consulta pelo caminho que funcionou por último e, se ele falhar na rede, tenta o outro. Há redes em que só o proxy chega
 * à Anthropic e redes em que o proxy (ou o PAC) barra a API e só a saída direta passa (às vezes com uma página HTML de
 * bloqueio e status 200). Os dois caminhos usam a rede do Chromium, então os dois confiam nos certificados do Windows. O
 * caminho é um só para a máquina inteira (a rede não muda com a conta) e começa pelo direto: o proxy é o que mais barra a API.
 */
export function createRoutedFetch(
  routes: Record<Route, FetchImpl>,
  warn: (msg: string) => void = console.warn
): (token: string) => Promise<FetchResult> {
  let route: Route = 'direct'
  return async (token) => {
    const first = await fetchUsage(token, routes[route])
    if (first.kind !== 'error' || !first.network) return first
    const other: Route = route === 'system' ? 'direct' : 'system'
    const second = await fetchUsage(token, routes[other])
    if (second.kind === 'error' && second.network) {
      warn(`[uso] sem conexão: ${route} ${first.detail}; ${other} ${second.detail}`)
      // Sempre na mesma ordem (proxy / direto), para o motivo no card ser comparável entre um usuário e outro.
      const [sys, dir] = route === 'system' ? [first, second] : [second, first]
      return { ...second, detail: `${sys.detail} / ${dir.detail}` }
    }
    warn(`[uso] ${route} falhou (${first.detail}); a consulta passa a sair por ${other}`)
    route = other
    return second
  }
}

/** Espera depois de `failures` erros seguidos: 4 min, 8 min… até 15 min. */
export const backoffMs = (failures: number): number => Math.min(MAX_BACKOFF_MS, POLL_MS * 2 ** failures)

/**
 * Espera depois de um 429. O `retry-after` do servidor vale como veio (sem somar a espera dos erros: ela só crescia e o
 * card ficava muito tempo desatualizado). Sem ele, 5 min, dobrando a cada 429 seguido, até 15 min.
 */
export const limitedMs = (failures: number, retryAfterMs?: number): number =>
  retryAfterMs && retryAfterMs > 0 ? retryAfterMs : Math.min(MAX_BACKOFF_MS, LIMITED_MS * 2 ** Math.max(0, failures - 1))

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
  /** Epoch ms da última consulta à API: os eventos não adiantam a próxima para antes de `POLL_MS` depois dela. */
  lastRequestAt: number
  /** O token que levou 401: consultar de novo com ele só gastaria o limite do endpoint. Só em memória, nunca em disco. */
  rejectedToken: string | null
}

/** A memória de uma conta que nunca foi consultada. */
export const freshMemory = (): PollMemory => ({
  snap: { status: 'loading', fiveHour: null, sevenDay: null, updatedAt: null },
  failures: 0,
  nextAt: 0,
  blockedUntil: 0,
  lastRequestAt: 0,
  rejectedToken: null
})

/** O motivo de uma falha só vale para ela: qualquer resultado novo o apaga. */
function withoutFailure(s: UsageSnapshot): UsageSnapshot {
  const { failure: _failure, ...rest } = s
  return rest
}

interface PollerDeps {
  onSnapshot: (s: UsageSnapshot) => void
  readToken?: () => string | null
  fetchUsage?: (token: string) => Promise<FetchResult>
  /** A memória da conta, mudada no lugar: o próximo poller da mesma conta continua dela. */
  memory?: PollMemory
  now?: () => number
}

/**
 * Consulta o uso agora (ou quando a memória da conta mandar) e depois a cada 2 min com o Claude Code em uso, ou 5 min
 * parado. Cada evento dos hooks (`nudge`) adianta a próxima consulta, sem passar de uma a cada `POLL_MS`. Erro de
 * rede/servidor: mantém os últimos dados e espera cada vez mais. 429: espera o que o servidor pediu, também no "Atualizar
 * agora". Sem token: avisa e segue no ritmo normal, porque o arquivo é relido a cada consulta. 401 (comum ao ligar o
 * computador: o token venceu com ele desligado): só relê o arquivo a cada `TOKEN_CHECK_MS` e consulta quando o Claude Code
 * renovar o token. Insistir com o token vencido acabava em 429. O mesmo token só volta a ser tentado depois de
 * `MAX_BACKOFF_MS`, para um 401 passageiro não prender o card.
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
  /** Epoch ms do último evento do Claude Code desta conta. */
  let activeAt = -Infinity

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
  const steady = (): number => (now() - activeAt < ACTIVE_WINDOW_MS ? POLL_MS : IDLE_POLL_MS)

  async function poll(): Promise<void> {
    if (running || stopped) return
    running = true
    clearTimeout(timer)
    let delay = steady()
    // Nada aqui pode deixar o ciclo parado: uma exceção (no card, na notificação) só perderia esta consulta.
    try {
      const token = read()
      if (!token) emit({ ...withoutFailure(m.snap), status: 'no-token' })
      else if (token === m.rejectedToken && now() - m.lastRequestAt < MAX_BACKOFF_MS) delay = TOKEN_CHECK_MS
      else {
        m.lastRequestAt = now()
        m.rejectedToken = null
        const r = await get(token)
        if (r.kind === 'ok') {
          m.failures = 0
          emit({ status: 'ok', ...r.usage, updatedAt: now() })
        } else if (r.kind === 'auth') {
          m.failures = 0
          m.rejectedToken = token
          delay = TOKEN_CHECK_MS
          emit({ ...withoutFailure(m.snap), status: 'auth' })
        } else {
          m.failures++
          if (r.kind === 'limited') {
            delay = limitedMs(m.failures, r.retryAfterMs)
            m.blockedUntil = now() + delay
          } else delay = Math.max(backoffMs(m.failures), r.retryAfterMs ?? 0)
          const last = withoutFailure(m.snap)
          emit(r.kind === 'error' && r.detail ? { ...last, status: 'error', failure: r.detail } : { ...last, status: r.kind })
        }
      }
    } catch (err) {
      console.warn('[uso] falha ao tratar a consulta:', err instanceof Error ? err.message : String(err))
    } finally {
      running = false
      schedule(delay)
    }
  }

  // Conta já vista (ou lida do disco): mostra o que se sabia dela e só consulta quando estava combinado.
  if (m.snap.status !== 'loading' || m.snap.updatedAt !== null) onSnapshot(m.snap)
  const wait = m.nextAt - now()
  if (wait > 0) schedule(wait)
  else void poll()
  return {
    refresh: (): void => {
      if (now() < m.blockedUntil) return
      // Pedido à mão: vale tentar até o token recusado.
      m.rejectedToken = null
      void poll()
    },
    /**
     * O Claude Code desta conta mandou um evento: o uso está mudando. Adianta a próxima consulta para daqui a pouco, mas
     * nunca para antes de `POLL_MS` depois da última, nem durante a pausa do 429 ou a espera de um erro.
     */
    nudge: (): void => {
      activeAt = now()
      if (stopped || running || m.failures > 0) return
      const at = Math.max(now() + NUDGE_DELAY_MS, m.lastRequestAt + POLL_MS, m.blockedUntil)
      if (at < m.nextAt) schedule(at - now())
    },
    /**
     * O vigia: a consulta combinada atrasou (o timer se perde ao suspender o Windows, por exemplo). Consulta já; no
     * horário, não faz nada.
     */
    check: (): void => {
      if (!running && now() > m.nextAt + LATE_MS) void poll()
    },
    stop: (): void => {
      stopped = true
      clearTimeout(timer)
    }
  }
}
