import { spawn } from 'node:child_process'
import { createServer } from 'node:http'
import { fileURLToPath } from 'node:url'
import { afterEach, describe, expect, it } from 'vitest'

const HOOK = fileURLToPath(new URL('./buddy-hook.js', import.meta.url))

/** Roda o hook com `stdin`; devolve código de saída, o que ele imprimiu e quanto demorou. */
function runHook(stdin, port, args = []) {
  return new Promise((resolve) => {
    const started = Date.now()
    const child = spawn(process.execPath, [HOOK, ...args], { env: { ...process.env, BUDDY_PORT: String(port) } })
    let out = ''
    child.stdout.on('data', (d) => (out += d))
    child.stderr.on('data', (d) => (out += d))
    child.on('exit', (code) => resolve({ code, out, ms: Date.now() - started }))
    child.stdin.end(stdin)
  })
}

let server
afterEach(() => server?.close())

function listen(handler) {
  server = createServer(handler)
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(server.address().port)))
}

// Cada teste abre o node: com a suíte inteira rodando junto (e o antivírus), isso passa fácil de 5 s.
describe('buddy-hook.js', { timeout: 30_000 }, () => {
  it('repassa só os campos usados e sai com 0 sem imprimir nada', async () => {
    let received
    const port = await listen((req, res) => {
      let body = ''
      req.on('data', (d) => (body += d))
      req.on('end', () => {
        received = { method: req.method, url: req.url, type: req.headers['content-type'], body: JSON.parse(body) }
        res.end()
      })
    })
    const payload = { hook_event_name: 'PreToolUse', session_id: 's1', tool_name: 'Write', tool_input: { content: 'segredo' } }
    const r = await runHook(JSON.stringify(payload), port)
    expect(r).toMatchObject({ code: 0, out: '' })
    expect(received).toEqual({
      method: 'POST',
      url: '/event',
      type: 'application/json',
      body: { hook_event_name: 'PreToolUse', session_id: 's1', tool_name: 'Write' }
    })
  })

  it('manda a pasta da conta que veio no comando (config_dir)', async () => {
    let received
    const port = await listen((req, res) => {
      let body = ''
      req.on('data', (d) => (body += d))
      req.on('end', () => {
        received = JSON.parse(body)
        res.end()
      })
    })
    const payload = { hook_event_name: 'Stop', session_id: 's1', tool_input: { content: 'segredo' } }
    const r = await runHook(JSON.stringify(payload), port, ['C:/Users/ana/.claude-my'])
    expect(r).toMatchObject({ code: 0, out: '' })
    expect(received).toEqual({ hook_event_name: 'Stop', session_id: 's1', config_dir: 'C:/Users/ana/.claude-my' })
  })

  it('sai com 0 em silêncio se o widget não está aberto', async () => {
    const port = await listen(() => {})
    server.close()
    const r = await runHook('{"hook_event_name":"Stop","session_id":"s"}', port)
    expect(r).toMatchObject({ code: 0, out: '' })
  })

  it('sai com 0 em silêncio com JSON inválido', async () => {
    const r = await runHook('isso não é json', 1)
    expect(r).toMatchObject({ code: 0, out: '' })
  })

  it('desiste em ~500 ms se o widget travar', async () => {
    const port = await listen(() => {}) // nunca responde
    // Só abrir o node já pode levar mais de 1 s com a máquina ocupada (os testes rodam em paralelo): desconta esse tempo,
    // medido na mesma hora, para medir só a espera do hook.
    const boot = await new Promise((resolve) => {
      const started = Date.now()
      spawn(process.execPath, ['-e', '']).on('exit', () => resolve(Date.now() - started))
    })
    const r = await runHook('{"hook_event_name":"Stop","session_id":"s"}', port)
    expect(r).toMatchObject({ code: 0, out: '' })
    expect(r.ms - boot).toBeLessThan(1500)
  })
})
