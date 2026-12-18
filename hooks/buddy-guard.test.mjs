import { spawn } from 'node:child_process'
import { copyFileSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterAll, afterEach, describe, expect, it } from 'vitest'

const require = createRequire(import.meta.url)
const { KINDS, DEFAULT_KINDS, LOG_NAME, detect, blockMessage, failMessage, readConfig } = require('./buddy-guard.js')
const HOOK = fileURLToPath(new URL('./buddy-guard.js', import.meta.url))

/** Completa 9 dígitos com os dois verificadores do CPF. */
function cpf(nine) {
  const d = nine.split('').map(Number)
  for (let n = 9; n < 11; n++) {
    const sum = d.slice(0, n).reduce((s, v, i) => s + v * (n + 1 - i), 0)
    d.push(((sum * 10) % 11) % 10)
  }
  return d.join('')
}
const formatCpf = (c) => `${c.slice(0, 3)}.${c.slice(3, 6)}.${c.slice(6, 9)}-${c.slice(9)}`

/** Completa um número com o dígito do Luhn. */
function luhn(partial) {
  const d = (partial + '0').split('').map(Number)
  let sum = 0
  for (let i = 0; i < d.length; i++) {
    let n = d[d.length - 1 - i]
    if (i % 2 === 1) n = n * 2 > 9 ? n * 2 - 9 : n * 2
    sum += n
  }
  return partial + ((10 - (sum % 10)) % 10)
}

const ALL = KINDS
const VALID_CPF = cpf('529982247')

describe('detect: CPF', () => {
  it('acha CPF formatado e só com números', () => {
    expect(detect(`meu cpf é ${formatCpf(VALID_CPF)}`, ALL)).toEqual(['cpf'])
    expect(detect(`cpf=${VALID_CPF};`, ALL)).toEqual(['cpf'])
  })
  it('ignora dígito verificador errado e sequência repetida', () => {
    const wrong = VALID_CPF.slice(0, 10) + ((Number(VALID_CPF[10]) + 1) % 10)
    expect(detect(formatCpf(wrong), ALL)).toEqual([])
    expect(detect('111.111.111-11', ALL)).toEqual([])
    expect(detect('00000000000', ALL)).toEqual([])
  })
  it('não pega 11 dígitos no meio de um número maior', () => {
    expect(detect(`9${VALID_CPF}`, ALL)).toEqual([])
    expect(detect(`${VALID_CPF}9`, ALL)).toEqual([])
    expect(detect(`1.${formatCpf(VALID_CPF)}`, ALL)).toEqual([])
  })
})

describe('detect: cartão', () => {
  const visa = luhn('411111111111111')
  it('acha cartão com espaço, hífen ou junto', () => {
    expect(detect('4111 1111 1111 1111', ALL)).toEqual(['card'])
    expect(detect('4111-1111-1111-1111', ALL)).toEqual(['card'])
    expect(detect(`cartão ${visa}.`, ALL)).toEqual(['card'])
    expect(detect('amex 3782 822463 10005', ALL)).toEqual(['card'])
  })
  it('ignora Luhn errado, bandeira desconhecida e número mais longo', () => {
    expect(detect('4111 1111 1111 1112', ALL)).toEqual([])
    expect(detect(luhn('911111111111111'), ALL)).toEqual([])
    expect(detect('4111 1111 1111 1111 2222', ALL)).toEqual([])
    expect(detect('0000 0000 0000 0000', ALL)).toEqual([])
  })
})

describe('detect: e-mail', () => {
  it('acha e-mail', () => {
    expect(detect('falar com ana.silva+rh@empresa.com.br', ALL)).toEqual(['email'])
  })
  it('ignora domínios de exemplo e o que não é e-mail', () => {
    expect(detect('dev@example.com, x@foo.test, y@sub.example.org', ALL)).toEqual([])
    expect(detect('import x from "@scope/pkg"; a@b', ALL)).toEqual([])
  })
})

describe('detect: telefone', () => {
  it.each(['(11) 98765-4321', '+55 11 98765-4321', '+5511987654321', '11 98765-4321', '98765-4321', '(21) 3456-7890'])(
    'acha %s',
    (phone) => {
      expect(detect(`ligue ${phone}`, ['phone'])).toEqual(['phone'])
    }
  )
  it('ignora datas, versões e números soltos', () => {
    expect(detect('em 2024-12-17, v1.2345-6789, id 12345678, JIRA-2024-1234', ['phone'])).toEqual([])
  })
})

describe('detect: tipos ligados', () => {
  const text = `cpf ${formatCpf(VALID_CPF)}, cartão 4111 1111 1111 1111, ana@empresa.com, (11) 98765-4321`
  it('só procura os tipos pedidos, na ordem de KINDS', () => {
    expect(detect(text, ALL)).toEqual(['cpf', 'card', 'email', 'phone'])
    expect(detect(text, DEFAULT_KINDS)).toEqual(['cpf', 'card', 'email', 'phone'])
    expect(detect(text, ['cpf', 'card'])).toEqual(['cpf', 'card'])
    expect(detect(text, ['email'])).toEqual(['email'])
    expect(detect(text, [])).toEqual([])
  })
  it('texto comum passa', () => {
    expect(detect('Refatore o SessionTracker e rode npm test. Porta 4747, timeout 500 ms.', ALL)).toEqual([])
  })
})

describe('detect: desempenho', () => {
  it.each([
    ['dígitos', '1'.repeat(1_000_000)],
    ['dígitos com espaço', '1 '.repeat(500_000)],
    ['letras', 'a'.repeat(1_000_000)],
    ['quase e-mail', 'a@a.'.repeat(250_000)],
    ['pontos e hífens', '1.2-'.repeat(250_000)]
  ])('confere 1 MB de %s em menos de 1 s', (_name, text) => {
    const started = performance.now()
    detect(text, ALL)
    expect(performance.now() - started).toBeLessThan(1000)
  })
})

describe('mensagens', () => {
  it('diz o tipo do dado, nunca o valor, nos dois idiomas', () => {
    const pt = blockMessage(['cpf', 'card', 'email'], 'pt')
    expect(pt).toContain('CPF, número de cartão e e-mail')
    expect(pt).toContain('Segurança → Filtro de dados pessoais')
    expect(blockMessage(['card'], 'en')).toContain('Security → Personal data filter')
    const en = blockMessage(['cpf'], 'en')
    expect(en).toContain('a CPF number')
    expect(en).not.toMatch(/\d{3}/)
    expect(failMessage('pt')).toContain('não conseguiu conferir')
    expect(failMessage('en')).toContain('could not check')
  })
})

const dirs = []
const tempDir = () => {
  const d = mkdtempSync(join(tmpdir(), 'buddy-guard-'))
  dirs.push(d)
  return d
}
afterAll(() => dirs.forEach((d) => rmSync(d, { recursive: true, force: true })))

describe('readConfig', () => {
  it('sem arquivo ou com arquivo inválido: todos os tipos, em português', () => {
    expect(DEFAULT_KINDS).toEqual(KINDS)
    const d = tempDir()
    expect(readConfig(join(d, 'nao-existe.json'))).toEqual({ kinds: DEFAULT_KINDS, lang: 'pt' })
    writeFileSync(join(d, 'ruim.json'), '{ quebrado')
    expect(readConfig(join(d, 'ruim.json'))).toEqual({ kinds: DEFAULT_KINDS, lang: 'pt' })
  })
  it('lê os tipos e o idioma, e ignora tipo desconhecido', () => {
    const f = join(tempDir(), 'buddy-guard.json')
    writeFileSync(f, JSON.stringify({ kinds: ['email', 'rg', 'cpf'], lang: 'en' }))
    expect(readConfig(f)).toEqual({ kinds: ['cpf', 'email'], lang: 'en' })
    writeFileSync(f, JSON.stringify({ kinds: [], lang: 'xx' }))
    expect(readConfig(f)).toEqual({ kinds: [], lang: 'pt' })
  })
})

// Cada teste abre o node uma ou duas vezes: com a suíte inteira rodando junto, isso passa fácil de 5 s.
describe('buddy-guard.js como hook', { timeout: 30_000 }, () => {
  let server
  afterEach(() => server?.close())

  /** Uma cópia do hook numa pasta própria, com a configuração ao lado (como o app faz em %APPDATA%). */
  function install(config) {
    const d = tempDir()
    const file = join(d, 'buddy-guard.js')
    copyFileSync(HOOK, file)
    if (config) writeFileSync(join(d, 'buddy-guard.json'), JSON.stringify(config))
    return file
  }

  function run(file, stdin, port, args = []) {
    return new Promise((resolve) => {
      const child = spawn(process.execPath, [file, ...args], { env: { ...process.env, BUDDY_PORT: String(port) } })
      let out = ''
      let err = ''
      child.stdout.on('data', (d) => (out += d))
      child.stderr.on('data', (d) => (err += d))
      child.on('exit', (code) => resolve({ code, out, err }))
      child.stdin.end(stdin)
    })
  }

  function listen() {
    const received = []
    server = createServer((req, res) => {
      let body = ''
      req.on('data', (d) => (body += d))
      req.on('end', () => {
        received.push(JSON.parse(body))
        res.end()
      })
    })
    return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve({ port: server.address().port, received })))
  }

  const event = (prompt) => JSON.stringify({ hook_event_name: 'UserPromptSubmit', session_id: 's1', prompt })

  it('bloqueia o prompt com CPF: código 2, motivo no stderr e aviso ao widget sem o texto', async () => {
    const { port, received } = await listen()
    const file = install({ kinds: ['cpf'], lang: 'pt' })
    const r = await run(file, event(`cadastre ${formatCpf(VALID_CPF)}`), port, ['C:/Users/ana/.claude'])
    expect(r.code).toBe(2)
    expect(r.out).toBe('')
    expect(r.err).toContain('prompt bloqueado')
    expect(r.err).not.toContain(VALID_CPF.slice(0, 3))
    expect(received).toEqual([{ hook_event_name: 'PromptBlocked', session_id: 's1', config_dir: 'C:/Users/ana/.claude' }])
  })

  it('anota o bloqueio ao lado do hook: a hora e os tipos, nunca o texto', async () => {
    const { port } = await listen()
    const file = install({ kinds: ['cpf', 'email'], lang: 'pt' })
    const before = Date.now()
    await run(file, event(`cadastre ${formatCpf(VALID_CPF)} ana@empresa.com`), port)
    const log = readFileSync(join(dirname(file), LOG_NAME), 'utf8')
    const lines = log.trim().split('\n').map((l) => JSON.parse(l))
    expect(lines).toHaveLength(1)
    expect(lines[0].kinds).toEqual(['cpf', 'email'])
    expect(lines[0].at).toBeGreaterThanOrEqual(before)
    expect(log).not.toContain(VALID_CPF.slice(3, 9))
    expect(log).not.toContain('empresa')
  })

  it('deixa passar o prompt limpo: código 0, sem escrever nada, sem anotar e sem avisar o widget', async () => {
    const { port, received } = await listen()
    const file = install()
    const r = await run(file, event('rode os testes'), port)
    expect(r).toEqual({ code: 0, out: '', err: '' })
    expect(received).toEqual([])
    expect(existsSync(join(dirname(file), LOG_NAME))).toBe(false)
  })

  it('respeita os tipos da configuração', async () => {
    const { port } = await listen()
    const r = await run(install({ kinds: ['email'], lang: 'en' }), event(`cpf ${VALID_CPF}`), port)
    expect(r.code).toBe(0)
    const blocked = await run(install({ kinds: ['email'], lang: 'en' }), event('mail ana@empresa.com'), port)
    expect(blocked.code).toBe(2)
    expect(blocked.err).toContain('an email address')
  })

  it('na dúvida, bloqueia: JSON inválido ou prompt que não é texto', async () => {
    const { port, received } = await listen()
    const file = install()
    for (const stdin of ['isso não é json', JSON.stringify({ hook_event_name: 'UserPromptSubmit', session_id: 's1' })]) {
      const r = await run(file, stdin, port)
      expect(r.code).toBe(2)
      expect(r.out).toBe('')
      expect(r.err).toContain('não conseguiu conferir')
    }
    expect(received).toEqual([])
  })

  it('bloqueia mesmo com o widget fechado', async () => {
    const { port } = await listen()
    server.close()
    const r = await run(install(), event(`cpf ${VALID_CPF}`), port)
    expect(r.code).toBe(2)
    expect(r.err).toContain('prompt bloqueado')
  })
})
