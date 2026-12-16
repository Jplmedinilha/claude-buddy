import { request, type Server } from 'node:http'
import { createServer as createNetServer } from 'node:net'
import { afterEach, describe, expect, it } from 'vitest'
import type { HookEvent } from '../shared/types'
import { startEventServer } from './events'

const freePort = (): Promise<number> =>
  new Promise((resolve) => {
    const s = createNetServer().listen(0, '127.0.0.1', () => {
      const { port } = s.address() as { port: number }
      s.close(() => resolve(port))
    })
  })

function post(
  port: number,
  body: string,
  headers: Record<string, string> = {},
  opts: { method?: string; path?: string } = {}
): Promise<number> {
  return new Promise((resolve, reject) => {
    const req = request(
      {
        host: '127.0.0.1',
        port,
        path: opts.path ?? '/event',
        method: opts.method ?? 'POST',
        headers: { 'Content-Type': 'application/json', ...headers }
      },
      (res) => {
        res.resume()
        resolve(res.statusCode!)
      }
    )
    req.on('error', reject)
    req.end(body)
  })
}

let server: Server | undefined
afterEach(() => server?.close())

async function start(): Promise<{ port: number; events: HookEvent[] }> {
  const port = await freePort()
  const events: HookEvent[] = []
  server = startEventServer((e) => events.push(e), port)
  await new Promise((r) => server!.once('listening', r))
  return { port, events }
}

const OK = JSON.stringify({ hook_event_name: 'PreToolUse', session_id: 's1', tool_name: 'Edit' })

describe('servidor de eventos', () => {
  it('escuta só em 127.0.0.1', async () => {
    await start()
    expect((server!.address() as { address: string }).address).toBe('127.0.0.1')
  })

  it('aceita um evento válido', async () => {
    const { port, events } = await start()
    expect(await post(port, OK)).toBe(204)
    expect(events).toEqual([{ hook_event_name: 'PreToolUse', session_id: 's1', tool_name: 'Edit' }])
  })

  it.each([
    ['JSON inválido', '{', {}, {}, 400],
    ['evento desconhecido', '{"hook_event_name":"X","session_id":"s"}', {}, {}, 400],
    ['rota errada', OK, {}, { path: '/outra' }, 404],
    ['método errado', '', {}, { method: 'GET' }, 405],
    ['pedido vindo de página da web', OK, { Origin: 'https://exemplo.com' }, {}, 403],
    ['Host estranho (DNS rebinding)', OK, { Host: 'exemplo.com:4747' }, {}, 403],
    ['sem JSON no Content-Type', OK, { 'Content-Type': 'text/plain' }, {}, 415],
    ['corpo grande demais', JSON.stringify({ hook_event_name: 'Stop', session_id: 's', x: 'a'.repeat(5000) }), {}, {}, 413]
  ])('recusa %s', async (_why, body, headers, opts, status) => {
    const { port, events } = await start()
    expect(await post(port, body, headers, opts)).toBe(status)
    expect(events).toEqual([])
  })

  it('porta ocupada não derruba o app', async () => {
    const { port } = await start()
    const other = startEventServer(() => {}, port)
    await new Promise((r) => other.once('error', r))
    expect(other.listening).toBe(false)
  })
})
