import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { UsageSnapshot } from '../shared/types'
import {
  backoffMs,
  createRoutedFetch,
  createUsagePoller,
  fetchUsage,
  IDLE_POLL_MS,
  LATE_MS,
  LIMITED_MS,
  limitedMs,
  MAX_BACKOFF_MS,
  NUDGE_DELAY_MS,
  parseUsage,
  POLL_MS,
  readToken,
  TOKEN_CHECK_MS,
  USAGE_URL,
  freshMemory,
  type FetchResult
} from './usage'

const API = {
  five_hour: { utilization: 37, utilization_precise: 36.1, resets_at: '2026-12-16T21:09:59.596049+00:00' },
  seven_day: { utilization: 13, resets_at: '2026-12-21T17:59:59.596076+00:00' },
  seven_day_opus: null,
  limits: [{ kind: 'session' }]
}

describe('readToken', () => {
  const file = (content: string | null): string => {
    const f = join(mkdtempSync(join(tmpdir(), 'buddy-cred-')), '.credentials.json')
    if (content !== null) writeFileSync(f, content)
    return f
  }
  it('lê claudeAiOauth.accessToken', () => {
    expect(readToken(file(JSON.stringify({ claudeAiOauth: { accessToken: 'tok' } })))).toBe('tok')
  })
  it.each([
    ['arquivo ausente', null],
    ['JSON corrompido', '{ quebrado'],
    ['sem claudeAiOauth', '{}'],
    ['token vazio', '{"claudeAiOauth":{"accessToken":""}}'],
    ['token que não é texto', '{"claudeAiOauth":{"accessToken":42}}'],
    ['JSON que não é objeto', 'null']
  ])('%s → null', (_why, content) => {
    expect(readToken(file(content))).toBeNull()
  })
})

describe('parseUsage', () => {
  it('pega sessão e semana', () => {
    expect(parseUsage(API)).toEqual({
      fiveHour: { utilization: 37, resetsAt: '2026-12-16T21:09:59.596049+00:00' },
      sevenDay: { utilization: 13, resetsAt: '2026-12-21T17:59:59.596076+00:00' }
    })
  })
  it('aguenta campos nulos, ausentes ou de tipo errado', () => {
    expect(parseUsage({ five_hour: null })).toEqual({ fiveHour: null, sevenDay: null })
    expect(parseUsage({ five_hour: { utilization: null, resets_at: null } })).toEqual({
      fiveHour: { utilization: null, resetsAt: null },
      sevenDay: null
    })
    expect(parseUsage({ five_hour: { utilization: '37', resets_at: 'ontem' } }).fiveHour).toEqual({
      utilization: null,
      resetsAt: null
    })
    expect(parseUsage({ five_hour: { utilization: Number.NaN } }).fiveHour?.utilization).toBeNull()
  })
  it.each([null, 'texto', 42, []])('formato estranho (%j) vira sem dados', (json) => {
    expect(parseUsage(json)).toEqual({ fiveHour: null, sevenDay: null })
  })
})

describe('fetchUsage', () => {
  const respond = (status: number, body: unknown, headers: Record<string, string> = {}) =>
    vi.fn(async () => new Response(typeof body === 'string' ? body : JSON.stringify(body), { status, headers }))

  it('manda o token e o cabeçalho beta', async () => {
    const f = respond(200, API)
    const r = await fetchUsage('tok', f)
    expect(r.kind).toBe('ok')
    const [url, init] = f.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe(USAGE_URL)
    expect(init.headers).toMatchObject({ Authorization: 'Bearer tok', 'anthropic-beta': 'oauth-2025-04-20' })
  })
  it('401 → auth', async () => {
    expect(await fetchUsage('tok', respond(401, {}))).toEqual({ kind: 'auth' })
  })
  it('429 vira pausa pedida e respeita Retry-After', async () => {
    expect(await fetchUsage('tok', respond(429, {}, { 'Retry-After': '600' }))).toEqual({
      kind: 'limited',
      retryAfterMs: 600_000
    })
    expect(await fetchUsage('tok', respond(429, {}))).toEqual({ kind: 'limited' })
  })
  it.each([
    ['500', respond(500, {}), { kind: 'error', detail: 'HTTP 500' }],
    ['corpo que não é JSON', respond(200, '{oi'), { kind: 'error', detail: 'resposta inválida' }],
    [
      'página de bloqueio do proxy (HTML com 200)',
      respond(200, '<html>bloqueado</html>', { 'Content-Type': 'text/html; charset=utf-8' }),
      { kind: 'error', network: true, detail: 'página HTML' }
    ],
    ['407 do proxy', respond(407, {}), { kind: 'error', network: true, detail: 'HTTP 407' }],
    [
      'falha de rede do Chromium',
      vi.fn(async () => Promise.reject(new Error('net::ERR_TUNNEL_CONNECTION_FAILED'))),
      { kind: 'error', network: true, detail: 'ERR_TUNNEL_CONNECTION_FAILED' }
    ],
    [
      'timeout',
      vi.fn(async () => Promise.reject(new DOMException('The operation was aborted due to timeout', 'TimeoutError'))),
      { kind: 'error', network: true, detail: 'timeout' }
    ]
  ])('%s → erro com o motivo', async (_why, f, expected) => {
    expect(await fetchUsage('tok', f)).toEqual(expected)
  })
})

describe('createRoutedFetch', () => {
  const ok = (): Promise<Response> => Promise.resolve(new Response(JSON.stringify(API), { status: 200 }))
  const fail = (code: string) => (): Promise<Response> => Promise.reject(new Error(`net::${code}`))

  const blockPage = (): Promise<Response> =>
    Promise.resolve(new Response('<html>bloqueado</html>', { status: 200, headers: { 'Content-Type': 'text/html' } }))

  it('começa pelo direto e não tenta o proxy quando ele funciona', async () => {
    const system = vi.fn(ok)
    const get = createRoutedFetch({ system, direct: vi.fn(ok) }, () => {})
    expect((await get('tok')).kind).toBe('ok')
    expect(system).not.toHaveBeenCalled()
  })

  it('direto sem chegar à Anthropic: tenta o proxy e passa a usar o proxy', async () => {
    const system = vi.fn(ok)
    const direct = vi.fn(fail('ERR_CONNECTION_TIMED_OUT'))
    const warn = vi.fn()
    const get = createRoutedFetch({ system, direct }, warn)
    expect((await get('tok')).kind).toBe('ok')
    expect((await get('tok')).kind).toBe('ok')
    expect(direct).toHaveBeenCalledTimes(1)
    expect(system).toHaveBeenCalledTimes(2)
    expect(warn).toHaveBeenCalledTimes(1)
    expect(String(warn.mock.calls[0][0])).not.toContain('tok')
  })

  it('volta ao direto quando o proxy devolve a página de bloqueio (outra rede)', async () => {
    let directUp = false
    const system = vi.fn(() => (directUp ? blockPage() : ok()))
    const direct = vi.fn(() => (directUp ? ok() : fail('ERR_CONNECTION_TIMED_OUT')()))
    const get = createRoutedFetch({ system, direct }, () => {})
    await get('tok') // direto falha, proxy funciona
    directUp = true
    expect((await get('tok')).kind).toBe('ok')
    expect(direct).toHaveBeenCalledTimes(2)
  })

  it('os dois falhando: o motivo traz os dois, proxy primeiro', async () => {
    const get = createRoutedFetch({ system: fail('ERR_TUNNEL_CONNECTION_FAILED'), direct: fail('ERR_TIMED_OUT') }, () => {})
    expect(await get('tok')).toEqual({ kind: 'error', network: true, detail: 'ERR_TUNNEL_CONNECTION_FAILED / ERR_TIMED_OUT' })
  })

  it.each([
    ['401', 401, 'auth'],
    ['429', 429, 'limited'],
    ['500', 500, 'error']
  ])('%s veio da Anthropic: não tenta o outro caminho', async (_s, status, kind) => {
    const system = vi.fn(ok)
    const get = createRoutedFetch({ system, direct: async () => new Response('{}', { status }) }, () => {})
    expect((await get('tok')).kind).toBe(kind)
    expect(system).not.toHaveBeenCalled()
  })
})

describe('backoffMs', () => {
  it('dobra a partir de 2 min, até 15 min', () => {
    expect(backoffMs(0)).toBe(POLL_MS)
    expect(backoffMs(1)).toBe(240_000)
    expect(backoffMs(2)).toBe(480_000)
    expect(backoffMs(3)).toBe(MAX_BACKOFF_MS)
  })
})

describe('limitedMs', () => {
  it('respeita o Retry-After como veio, sem somar a espera dos erros', () => {
    expect(limitedMs(4, 60_000)).toBe(60_000)
  })
  it('sem Retry-After (ou com 0): 5 min, dobrando a cada 429 seguido, até 15 min', () => {
    expect(limitedMs(1)).toBe(LIMITED_MS)
    expect(limitedMs(1, 0)).toBe(LIMITED_MS)
    expect(limitedMs(2)).toBe(2 * LIMITED_MS)
    expect(limitedMs(5)).toBe(MAX_BACKOFF_MS)
  })
})

describe('createUsagePoller', () => {
  afterEach(() => vi.useRealTimers())

  const ok: FetchResult = { kind: 'ok', usage: parseUsage(API) }

  function setup(results: FetchResult[], token: string | null = 'tok') {
    vi.useFakeTimers()
    vi.setSystemTime(1_000)
    const snaps: UsageSnapshot[] = []
    const fetchUsage = vi.fn(async (_t: string) => results.shift() ?? ok)
    const poller = createUsagePoller({ onSnapshot: (s) => snaps.push(s), readToken: () => token, fetchUsage })
    return { snaps, fetchUsage, poller }
  }

  it('consulta já ao iniciar e, sem o Claude Code em uso, a cada 5 min', async () => {
    const { snaps, fetchUsage, poller } = setup([])
    await vi.advanceTimersByTimeAsync(0)
    expect(snaps.at(-1)).toMatchObject({ status: 'ok', updatedAt: 1_000, fiveHour: { utilization: 37 } })
    await vi.advanceTimersByTimeAsync(IDLE_POLL_MS - 1)
    expect(fetchUsage).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(1)
    expect(fetchUsage).toHaveBeenCalledTimes(2)
    poller.stop()
  })

  describe('eventos do Claude Code (nudge)', () => {
    it('adiantam a próxima consulta, sem passar de uma a cada 2 min, e o ritmo fica de 2 min', async () => {
      const { fetchUsage, poller } = setup([])
      await vi.advanceTimersByTimeAsync(60_000)
      poller.nudge()
      // A última consulta foi em 1 s: a próxima fica para 2 min depois dela, não 15 s depois do evento.
      await vi.advanceTimersByTimeAsync(POLL_MS - 60_000 - 1)
      expect(fetchUsage).toHaveBeenCalledTimes(1)
      await vi.advanceTimersByTimeAsync(1)
      expect(fetchUsage).toHaveBeenCalledTimes(2)
      await vi.advanceTimersByTimeAsync(POLL_MS)
      expect(fetchUsage).toHaveBeenCalledTimes(3)
      poller.stop()
    })

    it('depois de um tempo parado, consultam 15 s depois do evento', async () => {
      const { fetchUsage, poller } = setup([])
      await vi.advanceTimersByTimeAsync(4 * 60_000)
      poller.nudge()
      await vi.advanceTimersByTimeAsync(NUDGE_DELAY_MS - 1)
      expect(fetchUsage).toHaveBeenCalledTimes(1)
      await vi.advanceTimersByTimeAsync(1)
      expect(fetchUsage).toHaveBeenCalledTimes(2)
      poller.stop()
    })

    it('não furam a pausa do 429 nem a espera de um erro', async () => {
      const { fetchUsage, poller } = setup([{ kind: 'limited', retryAfterMs: 300_000 }, { kind: 'error' }])
      await vi.advanceTimersByTimeAsync(0)
      poller.nudge()
      await vi.advanceTimersByTimeAsync(299_999)
      expect(fetchUsage).toHaveBeenCalledTimes(1)
      await vi.advanceTimersByTimeAsync(1)
      expect(fetchUsage).toHaveBeenCalledTimes(2)
      poller.nudge()
      await vi.advanceTimersByTimeAsync(backoffMs(2) - 1)
      expect(fetchUsage).toHaveBeenCalledTimes(2)
      poller.stop()
    })
  })

  it('o vigia consulta quando a consulta combinada atrasou (timer perdido ao suspender), e no horário não faz nada', async () => {
    const { fetchUsage, poller } = setup([])
    await vi.advanceTimersByTimeAsync(0)
    poller.check()
    await vi.advanceTimersByTimeAsync(0)
    expect(fetchUsage).toHaveBeenCalledTimes(1)
    // O relógio andou sem o timer disparar, como depois de o Windows suspender.
    vi.setSystemTime(Date.now() + IDLE_POLL_MS + LATE_MS + 1)
    poller.check()
    await vi.advanceTimersByTimeAsync(0)
    expect(fetchUsage).toHaveBeenCalledTimes(2)
    poller.stop()
  })

  it('uma exceção ao mostrar o resultado não para o ciclo de consultas', async () => {
    vi.useFakeTimers()
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    const fetchUsage = vi.fn(async (_t: string) => ({ kind: 'ok', usage: parseUsage(API) }) as FetchResult)
    const poller = createUsagePoller({
      onSnapshot: () => {
        throw new Error('card quebrado')
      },
      readToken: () => 'tok',
      fetchUsage
    })
    await vi.advanceTimersByTimeAsync(IDLE_POLL_MS)
    expect(fetchUsage).toHaveBeenCalledTimes(2)
    poller.stop()
    vi.restoreAllMocks()
  })

  it('sem token: avisa e tenta de novo no ritmo normal, sem chamar a API', async () => {
    const { snaps, fetchUsage, poller } = setup([], null)
    await vi.advanceTimersByTimeAsync(0)
    expect(snaps.at(-1)?.status).toBe('no-token')
    expect(fetchUsage).not.toHaveBeenCalled()
    poller.stop()
  })

  it('erro mantém os últimos dados e espera cada vez mais', async () => {
    const { snaps, fetchUsage, poller } = setup([ok, { kind: 'error' }, { kind: 'error' }])
    await vi.advanceTimersByTimeAsync(0)
    await vi.advanceTimersByTimeAsync(IDLE_POLL_MS)
    expect(snaps.at(-1)).toMatchObject({ status: 'error', updatedAt: 1_000, fiveHour: { utilization: 37 } })
    await vi.advanceTimersByTimeAsync(backoffMs(1))
    expect(fetchUsage).toHaveBeenCalledTimes(3)
    await vi.advanceTimersByTimeAsync(backoffMs(2) - 1)
    expect(fetchUsage).toHaveBeenCalledTimes(3)
    await vi.advanceTimersByTimeAsync(1)
    expect(fetchUsage).toHaveBeenCalledTimes(4)
    expect(snaps.at(-1)?.status).toBe('ok')
    poller.stop()
  })

  it('o motivo da falha vai no snapshot e some no resultado seguinte', async () => {
    const { snaps, poller } = setup([{ kind: 'error', network: true, detail: 'ERR_TIMED_OUT' }, { kind: 'auth' }])
    await vi.advanceTimersByTimeAsync(0)
    expect(snaps.at(-1)).toMatchObject({ status: 'error', failure: 'ERR_TIMED_OUT' })
    await vi.advanceTimersByTimeAsync(backoffMs(1))
    expect(snaps.at(-1)?.status).toBe('auth')
    expect(snaps.at(-1)).not.toHaveProperty('failure')
    poller.stop()
  })

  describe('401 (token vencido com o computador desligado)', () => {
    function expired() {
      vi.useFakeTimers()
      vi.setSystemTime(1_000)
      const snaps: UsageSnapshot[] = []
      const login = { token: 'velho' }
      const fetchUsage = vi.fn(async (t: string): Promise<FetchResult> => (t === 'velho' ? { kind: 'auth' } : ok))
      const poller = createUsagePoller({ onSnapshot: (s) => snaps.push(s), readToken: () => login.token, fetchUsage })
      return { snaps, login, fetchUsage, poller }
    }

    it('não insiste com o token recusado, nem com eventos, e consulta logo que ele é renovado', async () => {
      const { snaps, login, fetchUsage, poller } = expired()
      await vi.advanceTimersByTimeAsync(10 * 60_000)
      poller.nudge()
      await vi.advanceTimersByTimeAsync(60_000)
      expect(snaps.at(-1)?.status).toBe('auth')
      expect(fetchUsage).toHaveBeenCalledTimes(1)
      login.token = 'novo'
      await vi.advanceTimersByTimeAsync(TOKEN_CHECK_MS)
      expect(fetchUsage).toHaveBeenCalledTimes(2)
      expect(snaps.at(-1)?.status).toBe('ok')
      poller.stop()
    })

    it('tenta o mesmo token de novo depois de 15 min, ou na hora com o "Atualizar agora"', async () => {
      const { fetchUsage, poller } = expired()
      await vi.advanceTimersByTimeAsync(MAX_BACKOFF_MS)
      expect(fetchUsage).toHaveBeenCalledTimes(2)
      poller.refresh()
      await vi.advanceTimersByTimeAsync(0)
      expect(fetchUsage).toHaveBeenCalledTimes(3)
      poller.stop()
    })
  })

  it('números lidos do disco aparecem na hora, antes da consulta', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(1_000)
    const memory = freshMemory()
    memory.snap = { status: 'loading', ...parseUsage(API), updatedAt: 500 }
    const snaps: UsageSnapshot[] = []
    const poller = createUsagePoller({ onSnapshot: (s) => snaps.push(s), readToken: () => 'tok', fetchUsage: async () => ok, memory })
    expect(snaps).toEqual([memory.snap])
    await vi.advanceTimersByTimeAsync(0)
    expect(snaps.at(-1)).toMatchObject({ status: 'ok', updatedAt: 1_000 })
    poller.stop()
  })

  it('"Atualizar agora" consulta na hora e reinicia o relógio', async () => {
    const { fetchUsage, poller } = setup([])
    await vi.advanceTimersByTimeAsync(0)
    await vi.advanceTimersByTimeAsync(10_000)
    poller.refresh()
    await vi.advanceTimersByTimeAsync(0)
    expect(fetchUsage).toHaveBeenCalledTimes(2)
    await vi.advanceTimersByTimeAsync(IDLE_POLL_MS - 1)
    expect(fetchUsage).toHaveBeenCalledTimes(2)
    poller.stop()
  })

  it('descarta a resposta que chega depois do stop() (trocou de conta no meio da consulta)', async () => {
    vi.useFakeTimers()
    let answer: (r: FetchResult) => void = () => {}
    const snaps: UsageSnapshot[] = []
    const poller = createUsagePoller({
      onSnapshot: (s) => snaps.push(s),
      readToken: () => 'tok',
      fetchUsage: () => new Promise<FetchResult>((resolve) => (answer = resolve))
    })
    poller.stop()
    answer(ok)
    await vi.advanceTimersByTimeAsync(POLL_MS)
    expect(snaps).toEqual([])
  })

  it('429: espera o Retry-After, e o "Atualizar agora" não fura a pausa', async () => {
    const { snaps, fetchUsage, poller } = setup([{ kind: 'limited', retryAfterMs: 300_000 }])
    await vi.advanceTimersByTimeAsync(0)
    expect(snaps.at(-1)?.status).toBe('limited')
    poller.refresh()
    await vi.advanceTimersByTimeAsync(299_000)
    expect(fetchUsage).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(1_000)
    expect(fetchUsage).toHaveBeenCalledTimes(2)
    expect(snaps.at(-1)?.status).toBe('ok')
    poller.stop()
  })

  describe('memória da conta (trocar de conta e voltar)', () => {
    it('volta mostrando os números dela, sem consultar antes do combinado', async () => {
      vi.useFakeTimers()
      vi.setSystemTime(1_000)
      const memory = freshMemory()
      const fetchUsage = vi.fn(async (_t: string) => ({ kind: 'ok', usage: parseUsage(API) }) as FetchResult)
      const first = createUsagePoller({ onSnapshot: () => {}, readToken: () => 'tok', fetchUsage, memory })
      await vi.advanceTimersByTimeAsync(0)
      first.stop()
      await vi.advanceTimersByTimeAsync(30_000)
      const snaps: UsageSnapshot[] = []
      const again = createUsagePoller({ onSnapshot: (s) => snaps.push(s), readToken: () => 'tok', fetchUsage, memory })
      expect(snaps[0]).toMatchObject({ status: 'ok', updatedAt: 1_000 })
      await vi.advanceTimersByTimeAsync(IDLE_POLL_MS - 30_000 - 1)
      expect(fetchUsage).toHaveBeenCalledTimes(1)
      await vi.advanceTimersByTimeAsync(1)
      expect(fetchUsage).toHaveBeenCalledTimes(2)
      again.stop()
    })

    it('a pausa do 429 continua valendo para o próximo poller da mesma conta', async () => {
      vi.useFakeTimers()
      const memory = freshMemory()
      const results: FetchResult[] = [{ kind: 'limited', retryAfterMs: 300_000 }]
      const fetchUsage = vi.fn(async (_t: string) => results.shift() ?? ({ kind: 'ok', usage: parseUsage(API) } as FetchResult))
      createUsagePoller({ onSnapshot: () => {}, readToken: () => 'tok', fetchUsage, memory }).stop()
      await vi.advanceTimersByTimeAsync(0)
      const again = createUsagePoller({ onSnapshot: () => {}, readToken: () => 'tok', fetchUsage, memory })
      again.refresh()
      await vi.advanceTimersByTimeAsync(299_000)
      expect(fetchUsage).toHaveBeenCalledTimes(1)
      await vi.advanceTimersByTimeAsync(1_000)
      expect(fetchUsage).toHaveBeenCalledTimes(2)
      again.stop()
    })

    it('a resposta que chega depois do stop() fica na memória da conta, sem ir para o card', async () => {
      vi.useFakeTimers()
      vi.setSystemTime(5_000)
      let answer: (r: FetchResult) => void = () => {}
      const memory = freshMemory()
      const snaps: UsageSnapshot[] = []
      const poller = createUsagePoller({
        onSnapshot: (s) => snaps.push(s),
        readToken: () => 'tok',
        fetchUsage: () => new Promise<FetchResult>((resolve) => (answer = resolve)),
        memory
      })
      poller.stop()
      answer({ kind: 'ok', usage: parseUsage(API) })
      await vi.advanceTimersByTimeAsync(0)
      expect(snaps).toEqual([])
      expect(memory.snap).toMatchObject({ status: 'ok', updatedAt: 5_000 })
      expect(memory.nextAt).toBe(5_000 + IDLE_POLL_MS)
    })
  })

  it('para de consultar depois de stop()', async () => {
    const { fetchUsage, poller } = setup([])
    await vi.advanceTimersByTimeAsync(0)
    poller.stop()
    await vi.advanceTimersByTimeAsync(POLL_MS * 3)
    expect(fetchUsage).toHaveBeenCalledTimes(1)
  })
})
