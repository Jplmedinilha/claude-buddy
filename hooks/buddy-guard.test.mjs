import { spawn } from 'node:child_process'
import { copyFileSync, existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterAll, afterEach, describe, expect, it } from 'vitest'

const require = createRequire(import.meta.url)
const {
  KINDS,
  SENSITIVE_KINDS,
  DEFAULT_KINDS,
  LOG_NAME,
  CLIPBOARD_PS,
  normalize,
  tokens,
  keyValueHits,
  find,
  detect,
  redact,
  redactAll,
  reviewCode,
  readReview,
  copyRedacted,
  decide,
  isSecretFile,
  blockMessage,
  fileMessage,
  failMessage,
  readConfig
} = require('./buddy-guard.js')
const HOOK = fileURLToPath(new URL('./buddy-guard.js', import.meta.url))
const SALT = '00112233445566778899aabbccddeeff'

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

/** Completa 12 caracteres (dígitos e maiúsculas) com os dois verificadores do CNPJ. */
function cnpj(twelve) {
  const c = twelve.split('').map((ch) => ch.charCodeAt(0) - 48)
  const weights = [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]
  for (const n of [12, 13]) {
    const sum = c.slice(0, n).reduce((s, v, i) => s + v * weights[i + 13 - n], 0)
    const r = sum % 11
    c.push(r < 2 ? 0 : 11 - r)
  }
  return twelve + c.slice(12).join('')
}
const formatCnpj = (c) => `${c.slice(0, 2)}.${c.slice(2, 5)}.${c.slice(5, 8)}/${c.slice(8, 12)}-${c.slice(12)}`

describe('detect: CNPJ', () => {
  it('confere com o exemplo clássico da Receita', () => {
    expect(cnpj('112223330001')).toBe('11222333000181')
  })
  it('acha CNPJ numérico formatado e só com números', () => {
    expect(detect('cnpj 11.222.333/0001-81', ['cnpj'])).toEqual(['cnpj'])
    expect(detect('cnpj=11222333000181;', ['cnpj'])).toEqual(['cnpj'])
  })
  it('acha o CNPJ alfanumérico formatado, mas não 14 maiúsculas soltas', () => {
    const alpha = cnpj('12ABC34501DE')
    expect(detect(`empresa ${formatCnpj(alpha)}`, ['cnpj'])).toEqual(['cnpj'])
    expect(detect(`id ${alpha}`, ['cnpj'])).toEqual([])
  })
  it('ignora verificador errado, sequência repetida e número maior', () => {
    expect(detect('11.222.333/0001-82', ['cnpj'])).toEqual([])
    expect(detect('00.000.000/0000-00', ['cnpj'])).toEqual([])
    expect(detect('911222333000181', ['cnpj'])).toEqual([])
  })
})

describe('detect: segredos', () => {
  // Montados aos pedaços: o texto do arquivo não pode parecer um segredo de verdade para os scanners do GitHub.
  const join = (...parts) => parts.join('')
  it.each([
    ['chave privada', join('-----BEGIN ', 'RSA PRIVATE', ' KEY-----\nMIIE...')],
    ['chave privada OpenSSH', join('-----BEGIN ', 'OPENSSH PRIVATE', ' KEY-----')],
    ['AWS', join('AKIA', 'Q3EGRT7WPLM2XN4K')],
    ['GitHub', join('gh', 'p_', 'a1B2c3D4e5F6g7H8i9J0k1L2m3N4o5P6q7R8')],
    ['GitHub fine-grained', join('github', '_pat_', '11ABCDEFG0123456789_abcdefghij')],
    ['GitLab', join('gl', 'pat-', 'abcdefghij0123456789')],
    ['Anthropic', join('sk-', 'ant-api03-', 'abcdefghijklmnopqrstuvwxyz012345')],
    ['OpenAI', join('sk-', 'proj-', 'abcdefghijklmnopqrstuvwxyz012345')],
    ['Slack', join('xo', 'xb-', '1234567890-abcdefghij')],
    ['Google', join('AI', 'za', 'SyA1b2C3d4E5f6G7h8I9j0K1l2M3n4O5p6Q')],
    ['Stripe', join('sk', '_live_', 'abcdefghijklmnopqrstuvwx')],
    ['npm', join('npm', '_', 'abcdefghijklmnopqrstuvwxyz0123456789')],
    ['JWT', join('ey', 'JhbGciOiJIUzI1NiJ9', '.', 'ey', 'JzdWIiOiIxMjM0NTY3ODkwIn0', '.', 'dozjgNryP4J3jVmNHl0w5N_XgL0n3I9PlFUP0THsR8U')],
    ['Azure Storage', join('Account', 'Key=', 'a'.repeat(86), '==')]
  ])('acha %s', (_name, secret) => {
    expect(detect(`use isto: ${secret}`, ['secret'])).toEqual(['secret'])
  })
  it('ignora chave de exemplo da documentação e texto parecido', () => {
    expect(detect(join('AKIA', 'IOSFODNN7', 'EXAMPLE'), ['secret'])).toEqual([])
    expect(detect('risk-assessment, task-runner, desk-lamp e sk-short', ['secret'])).toEqual([])
    expect(detect('o arquivo id_rsa.pub e a palavra PRIVATE KEY soltas', ['secret'])).toEqual([])
  })
})

describe('find: trechos achados', () => {
  it('devolve o tipo e a posição de cada trecho, para mascarar sem guardar o valor', () => {
    const cpfText = formatCpf(VALID_CPF)
    const text = `a ${cpfText} b ana@empresa.com`
    expect(find(text, ALL)).toEqual([
      { kind: 'cpf', start: 2, end: 2 + cpfText.length },
      { kind: 'email', start: text.indexOf('ana@'), end: text.length }
    ])
    expect(find(text, ['email']).map((s) => s.kind)).toEqual(['email'])
  })
})

describe('arquivos sensíveis', () => {
  it.each([
    '.env',
    'C:\\proj\\.env.local',
    '/app/.env.production',
    'certs/server.pem',
    'tls.KEY',
    'C:/Users/ana/.ssh/id_ed25519',
    '~/.aws/credentials',
    'C:/Users/ana/.claude/.credentials.json',
    '.git-credentials',
    'cofre.kdbx'
  ])('barra %s', (file) => {
    expect(isSecretFile(file)).toBe(true)
  })
  it.each(['.env.example', '.env.sample', '.envrc.md', 'src/env.ts', 'id_ed25519.pub', 'README.md', '.npmrc', ''])(
    'deixa ler %s',
    (file) => {
      expect(isSecretFile(file)).toBe(false)
    }
  )

  const config = { kinds: ALL, lang: 'pt', files: true }
  const tool = (tool_name, tool_input) => ({ hook_event_name: 'PreToolUse', session_id: 's1', tool_name, tool_input })
  it('o PreToolUse barra Read e Grep num arquivo sensível, com o nome do arquivo e nunca o conteúdo', () => {
    const r = decide(tool('Read', { file_path: 'C:/proj/.env' }), config)
    expect(r.kinds).toEqual(['file'])
    expect(r.message).toContain('".env"')
    expect(r.message).toContain('Não tente ler o arquivo de outro jeito')
    expect(decide(tool('Grep', { pattern: 'KEY', path: 'C:/proj/.env.local' }), config)?.kinds).toEqual(['file'])
    expect(decide(tool('Grep', { pattern: 'x', glob: '*.pem' }), config)?.kinds).toEqual(['file'])
  })
  it('deixa passar arquivo comum, ferramenta sem caminho e tudo com os arquivos desligados', () => {
    expect(decide(tool('Read', { file_path: 'C:/proj/src/index.ts' }), config)).toBeNull()
    expect(decide(tool('Grep', { pattern: 'x' }), config)).toBeNull()
    expect(decide(tool('Read', { file_path: '.env' }), { ...config, files: false })).toBeNull()
    expect(fileMessage('C:\\proj\\.env', 'en')).toContain('reading ".env" was blocked')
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

const NEW_PERF = ['logradouros', 'nomes', 'dois-pontos', 'chave e valor', 'CSV', 'quase IPv6', 'camelCase', 'rótulos de nascimento']

describe('detect: desempenho', () => {
  it.each([
    ['dígitos', '1'.repeat(1_000_000)],
    ['dígitos com espaço', '1 '.repeat(500_000)],
    ['letras', 'a'.repeat(1_000_000)],
    ['quase e-mail', 'a@a.'.repeat(250_000)],
    ['pontos e hífens', '1.2-'.repeat(250_000)],
    ['maiúsculas e barras', 'AB.C/'.repeat(200_000)],
    ['quase JWT', 'eyJ'.repeat(333_333)],
    ['quase JWT com pontos', 'eyJaaaaaaaaaaa.'.repeat(66_000)],
    ['quase chave', 'sk-'.repeat(333_333)],
    ['traços', '-----'.repeat(200_000)],
    ['logradouros', 'Rua A '.repeat(166_000)],
    ['nomes', 'Maria Silva '.repeat(83_000)],
    ['dois-pontos', 'a:a:'.repeat(250_000)],
    ['chave e valor', 'religiao: x\n'.repeat(83_000)],
    ['CSV', 'a,b\n'.repeat(250_000)],
    ['quase IPv6', '2001:'.repeat(200_000)],
    ['camelCase', 'aB'.repeat(500_000)],
    ['rótulos de nascimento', 'nascido em '.repeat(90_000)]
  ])('confere 1 MB de %s em menos de 1 s, com todos os tipos', (name, text) => {
    // O modo só muda o léxico: as regras com formato rodam uma vez, os casos novos nos dois modos.
    const modes = NEW_PERF.includes(name) ? ['context', 'strict'] : ['strict']
    for (const mode of modes) {
      // Tempo de CPU deste processo (o Vitest roda cada arquivo num processo próprio): mede o algoritmo, não a fila da
      // CPU com a suíte inteira rodando junto. Backtracking catastrófico estoura isto do mesmo jeito.
      const started = process.cpuUsage()
      detect(text, ALL, { mode })
      const { user, system } = process.cpuUsage(started)
      expect((user + system) / 1000).toBeLessThan(1000)
    }
  })
})

describe('mensagens', () => {
  it('diz o tipo do dado, nunca o valor, nos dois idiomas', () => {
    const pt = blockMessage(['cpf', 'card', 'email'], 'pt')
    expect(pt).toContain('CPF, número de cartão e e-mail')
    expect(blockMessage(['cnpj', 'secret'], 'pt')).toContain('CNPJ e chave de API, token ou chave privada')
    expect(blockMessage(['secret'], 'en')).toContain('an API key, token or private key')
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
  const defaults = { kinds: DEFAULT_KINDS, lang: 'pt', files: true, mode: 'context', copy: true, review: true, salt: null }
  it('sem arquivo ou com arquivo inválido: os tipos do padrão (sem nome), em português, no modo com contexto', () => {
    expect(DEFAULT_KINDS).toEqual(KINDS.filter((k) => k !== 'name'))
    const d = tempDir()
    expect(readConfig(join(d, 'nao-existe.json'))).toEqual(defaults)
    writeFileSync(join(d, 'ruim.json'), '{ quebrado')
    expect(readConfig(join(d, 'ruim.json'))).toEqual(defaults)
  })
  it('lê os tipos e o idioma, e ignora tipo desconhecido', () => {
    const f = join(tempDir(), 'buddy-guard.json')
    writeFileSync(f, JSON.stringify({ kinds: ['email', 'xyz', 'cpf'], lang: 'en' }))
    expect(readConfig(f)).toEqual({ ...defaults, kinds: ['cpf', 'email'], lang: 'en' })
    writeFileSync(f, JSON.stringify({ kinds: [], lang: 'xx' }))
    expect(readConfig(f)).toEqual({ ...defaults, kinds: [] })
  })
  it('lê o modo, a cópia, o "eu revisei" e o sal; sem sal, sem o "eu revisei"', () => {
    const f = join(tempDir(), 'buddy-guard.json')
    writeFileSync(f, JSON.stringify({ kinds: ['cpf'], mode: 'strict', copy: false, review: false, salt: SALT }))
    expect(readConfig(f)).toMatchObject({ mode: 'strict', copy: false, review: false, salt: SALT })
    writeFileSync(f, JSON.stringify({ kinds: ['cpf'], mode: 'xx', salt: 'curto' }))
    expect(readConfig(f)).toMatchObject({ mode: 'context', copy: true, review: true, salt: null })
  })
})

// Cada teste abre o node uma ou duas vezes: com a suíte inteira rodando junto, isso passa fácil de 5 s.
describe('buddy-guard.js como hook', { timeout: 30_000 }, () => {
  let server
  afterEach(() => server?.close())

  /**
   * Uma cópia do hook numa pasta própria, com a configuração ao lado (como o app faz em %APPDATA%). Sem a cópia para a
   * área de transferência: o teste não pode mexer na do usuário.
   */
  function install(config = {}) {
    const d = tempDir()
    const file = join(d, 'buddy-guard.js')
    copyFileSync(HOOK, file)
    writeFileSync(join(d, 'buddy-guard.json'), JSON.stringify({ kinds: DEFAULT_KINDS, copy: false, ...config }))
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

  it('no PreToolUse, barra a leitura do .env (código 2, nome no stderr, `file` no registro) e deixa o resto', async () => {
    const { port, received } = await listen()
    const file = install()
    const read = (file_path) =>
      JSON.stringify({ hook_event_name: 'PreToolUse', session_id: 's1', tool_name: 'Read', tool_input: { file_path } })
    const blocked = await run(file, read('C:/proj/.env'), port)
    expect(blocked.code).toBe(2)
    expect(blocked.out).toBe('')
    expect(blocked.err).toContain('leitura de ".env" bloqueada')
    const log = readFileSync(join(dirname(file), LOG_NAME), 'utf8')
    expect(JSON.parse(log.trim()).kinds).toEqual(['file'])
    expect(received.map((e) => e.hook_event_name)).toEqual(['PromptBlocked'])
    expect(await run(file, read('C:/proj/src/index.ts'), port)).toEqual({ code: 0, out: '', err: '' })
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

  it('no bloqueio, mostra a versão mascarada e o código; com o código certo, deixa passar e anota a liberação', async () => {
    const { port, received } = await listen()
    const file = install({ salt: SALT })
    const prompt = `O colaborador ${formatCpf(VALID_CPF)} foi diagnosticado com depressão.`
    const blocked = await run(file, event(prompt), port)
    expect(blocked.code).toBe(2)
    expect(blocked.out).toBe('')
    expect(blocked.err).toContain('CPF e dado sensível (saúde)')
    expect(blocked.err).toContain('O colaborador [CPF-1] foi diagnosticado com [HEALTH-1].')
    expect(blocked.err).not.toContain(VALID_CPF.slice(3, 6))
    expect(blocked.err).not.toContain('depress')
    const code = /#revisado-([0-9A-Z]{4})/.exec(blocked.err)[1]
    const ok = await run(file, event(`#revisado-${code} ${prompt}`), port)
    expect(ok).toEqual({ code: 0, out: '', err: '' })
    const wrong = await run(file, event(`#revisado-${code} ${prompt} ana@empresa.com`), port)
    expect(wrong.code).toBe(2)
    const lines = readFileSync(join(dirname(file), LOG_NAME), 'utf8').trim().split('\n').map((l) => JSON.parse(l))
    expect(lines.map((l) => [l.kinds, l.action])).toEqual([
      [['cpf', 'health'], undefined],
      [['cpf', 'health'], 'reviewed'],
      [['cpf', 'email', 'health'], undefined]
    ])
    // A liberação não é um bloqueio: o boneco não tritura.
    expect(received).toHaveLength(2)
  })
})

// ---------- 0.8.0: dados sensíveis, mascarar e "eu revisei" ----------

const NOW = Date.UTC(2026, 11, 18, 12)
const on = (text, kind, mode = 'context') => detect(text, [kind], { mode, now: NOW }).includes(kind)

describe('normalize e tokens', () => {
  it('tira acentos e maiúsculas sem mudar o tamanho', () => {
    expect(normalize('Católica ÁRVORE ção')).toBe('catolica arvore cao')
    expect(normalize('Católica').length).toBe('Católica'.length)
  })
  it('separa snake_case e camelCase, mas não siglas', () => {
    expect(tokens('healthCheck cor_raca PcD HIV HTTPServer').map((t) => t.word)).toEqual([
      'health', 'check', 'cor', 'raca', 'pcd', 'hiv', 'http', 'server'
    ])
    const [a, b] = tokens('corRaca')
    expect([a.start, a.end, b.start, b.end]).toEqual([0, 3, 3, 7])
  })
})

describe('keyValueHits: campo sensível com valor', () => {
  const kinds = (text) => keyValueHits(text).map((h) => h.kind)
  it.each(['"religiao": "catolica"', 'religiao=espirita', 'Religião: umbanda', "tipo_sanguineo: 'O+'", 'corRaca: parda'])(
    'conta %s',
    (text) => {
      expect(kinds(text)).toHaveLength(1)
    }
  )
  it('o trecho é o valor, sem as aspas', () => {
    const text = '{"religiao": "catolica"}'
    const [h] = keyValueHits(text)
    expect(text.slice(h.start, h.end)).toBe('catolica')
  })
  it.each([
    'religiao: string',
    'religiao?: string',
    'religiao: Religiao | null',
    'religiao VARCHAR(20)',
    'religiao = ?',
    'WHERE religiao = :religiao',
    'if (p.religiao === x)',
    'religiao: pessoa.religiao',
    'religiao: obrigatorio',
    'religiao: ""',
    "religion: 'Religião'",
    "genetic: 'Dado genético'",
    "ethnicity: 'Racial or ethnic origin'",
    "rg: 'RG (ID card)'",
    "religion: 'Religião ou crença declarada.'"
  ])('não conta %s (sem valor ou com um rótulo no lugar)', (text) => {
    expect(kinds(text)).toEqual([])
  })
  it('CSV: só com linha de dados', () => {
    expect(detect('nome,religiao\nAna,umbanda', ['religion'])).toEqual(['religion'])
    expect(detect('nome,religiao', ['religion'])).toEqual([])
    expect(detect('id;raca;cidade\n1;parda;Campinas\n2;;Santos', ['ethnicity'])).toEqual(['ethnicity'])
    // Uma lista em código (`'rg',` numa linha, `'card',` na outra) não é tabela: o cabeçalho tem uma coluna só.
    expect(detect("[\n  'rg',\n  'card',\n  'email'\n]", ['rg'])).toEqual([])
  })
})

describe('dados pessoais com formato', () => {
  it('RG: só com rótulo; o dígito de SP é conferido', () => {
    expect(on('RG 12.345.678-2', 'rg')).toBe(true)
    expect(on('O RG do candidato é 12.345.678-2', 'rg')).toBe(true)
    expect(on('identidade nº 1.234.567-X', 'rg')).toBe(true)
    expect(on('12.345.678-2', 'rg')).toBe(false)
    expect(on('RG 12.345.678-9', 'rg')).toBe(false)
  })
  it('nascimento: data com rótulo e lugar; data solta não', () => {
    expect(on('nascido em 03/04/1990', 'birth')).toBe(true)
    expect(on('DN: 1990-04-03', 'birth')).toBe(true)
    expect(on('natural de Campinas', 'birth')).toBe(true)
    expect(on('nascida em 12 de maio de 1978', 'birth')).toBe(true)
    expect(on('o deploy de 03/04/1990', 'birth')).toBe(false)
  })
  it('endereço: logradouro + nome + número, ou CEP perto de logradouro', () => {
    expect(on('Rua das Flores, 123', 'address')).toBe(true)
    expect(on('Av. Paulista 1000 apto 52', 'address')).toBe(true)
    expect(on('o CEP da rua é 01310-100', 'address')).toBe(true)
    expect(on('a rua principal do mapa', 'address')).toBe(false)
    expect(on('Rua Maria Antonia sem número', 'address')).toBe(false)
    expect(on('o código 01310-100 do pedido', 'address')).toBe(false)
  })
  it('IP: público conta; privado, loopback, documentação e versão não', () => {
    expect(on('acesso de 200.147.3.10', 'ip')).toBe(true)
    expect(on('2804:14c:1234:5678::1', 'ip')).toBe(true)
    for (const text of ['10.0.0.1', '192.168.1.1', '127.0.0.1', '203.0.113.5', '0.0.0.0', 'v1.2.3.4', 'version 1.2.3.4', '::1', 'fe80::1', '2001:db8::1', '12:30:45']) {
      expect(on(text, 'ip'), text).toBe(false)
    }
  })
  it('localização: par com 4+ casas dentro do intervalo', () => {
    expect(on('-23.55052, -46.63331.', 'location')).toBe(true)
    expect(on('1.5, 2.5', 'location')).toBe(false)
    expect(on('95.12345, 10.12345', 'location')).toBe(false)
  })
  it('cookie: cabeçalho com valor ou nome conhecido; a palavra solta não', () => {
    expect(on('Cookie: JSESSIONID=abc123456789', 'cookie')).toBe(true)
    expect(on('Set-Cookie: sid=a8f3k2l9m0q7; Path=/', 'cookie')).toBe(true)
    expect(on('PHPSESSID=9f8e7d6c5b4a', 'cookie')).toBe(true)
    expect(on('precisamos de um cookie de sessão', 'cookie')).toBe(false)
  })
  it('nome: prenome da lista + sobrenome; sozinho ou em logradouro não', () => {
    expect(on('Maria Aparecida da Silva', 'name')).toBe(true)
    expect(on('Hoje Pedro Souza ligou', 'name')).toBe(true)
    expect(on('Maria', 'name')).toBe(false)
    expect(on('Rua Maria Antonia', 'name')).toBe(false)
    expect(on('São Paulo Futebol', 'name')).toBe(false)
  })
  it('renda: palavra + valor em reais perto de uma pessoa; tabela de pagamentos', () => {
    expect(on('O salário do colaborador é R$ 8.500,00', 'income')).toBe(true)
    expect(on('o salário mínimo é R$ 1.518', 'income')).toBe(false)
    expect(on('o salário mínimo é R$ 1.518', 'income', 'strict')).toBe(true)
    expect(on('nome;valor_pago\nJoana;350,00', 'income')).toBe(true)
  })
})

describe('dados sensíveis e de crianças', () => {
  it.each([
    ['health', 'O paciente foi diagnosticado com câncer.'],
    ['health', 'CID F32.1'],
    ['religion', 'Sou evangélico.'],
    ['ethnicity', 'O candidato se autodeclarou pardo.'],
    ['ethnicity', 'O aluno, de cor preta segundo a ficha.'],
    ['politics', 'O colaborador é filiado ao PT, segundo o partido.'],
    ['union', 'O funcionário é sindicalizado.'],
    ['genetic', 'O paciente fez exame genético.'],
    ['biometric', 'A impressão digital do colaborador foi cadastrada.'],
    ['sexual', 'Ela é homossexual.'],
    ['minor', 'Meu filho de 7 anos.'],
    ['minor', 'nascido em 03/04/2019'],
    ['minor', 'O dependente é menor de idade.']
  ])('%s: acha "%s" nos dois modos', (kind, text) => {
    expect(on(text, kind)).toBe(true)
    expect(on(text, kind, 'strict')).toBe(true)
  })
  it('com contexto, o termo sozinho não basta; no modo estrito, basta', () => {
    expect(on('A LGPD protege a vida sexual e a filiação sindical.', 'sexual')).toBe(false)
    expect(on('A LGPD protege a vida sexual e a filiação sindical.', 'sexual', 'strict')).toBe(true)
    expect(on('Para crianças, o app usa fonte maior.', 'minor')).toBe(false)
  })
  it('termo fraco precisa da palavra da categoria, até no modo estrito', () => {
    expect(on('.btn { color: black; background: white }', 'ethnicity', 'strict')).toBe(false)
    expect(on('o fundo preto do colaborador', 'ethnicity')).toBe(false)
    expect(on("const lang = 'pt'", 'politics', 'strict')).toBe(false)
    expect(on('O DNA da empresa é inovação.', 'genetic', 'strict')).toBe(false)
  })
  it('recurso do sistema não é dado de pessoa: "tem biometria" não conta sem uma pessoa', () => {
    expect(on('O sistema tem reconhecimento facial.', 'biometric')).toBe(false)
  })
  it('tempo não é idade: "há 5 anos" e "5 anos de casa" não contam', () => {
    expect(on('O colaborador está aqui há 5 anos.', 'minor')).toBe(false)
    expect(on('O colaborador tem 5 anos de casa.', 'minor')).toBe(false)
  })
})

/** O corpus sintético da avaliação (`fixtures/guard-corpus`). `\n` no arquivo vira quebra de linha. */
function corpus(name) {
  return readFileSync(new URL(`./fixtures/guard-corpus/${name}`, import.meta.url), 'utf8')
    .split(/\r?\n/)
    .filter((l) => l && !l.startsWith('#'))
    .map((l) => l.replaceAll('\\n', '\n'))
}

describe('corpus de avaliação', () => {
  const positives = corpus('positivos.txt').map((l) => l.split('\t'))
  it('acha pelo menos 95% dos positivos no modo com contexto', () => {
    const found = positives.filter(([kind, text]) => detect(text, ALL, { now: NOW }).includes(kind))
    expect(found.length / positives.length).toBeGreaterThanOrEqual(0.95)
  })
  it('não barra nenhum negativo no modo com contexto, com os tipos do padrão', () => {
    expect(corpus('negativos.txt').filter((text) => detect(text, DEFAULT_KINDS, { now: NOW }).length > 0)).toEqual([])
  })
  it('a versão mascarada de todo positivo passa no modo estrito, com todos os tipos, e não tem nenhum trecho achado', () => {
    for (const [, text] of positives) {
      const options = { mode: 'strict', now: NOW }
      const masked = redactAll(text, ALL, options)
      expect(detect(masked, ALL, options), masked).toEqual([])
      for (const h of find(text, ALL, options)) {
        const value = text.slice(h.start, h.end)
        if (value.length > 3) expect(masked, value).not.toContain(value)
      }
    }
  })
})

describe('redact', () => {
  const cpfText = formatCpf(VALID_CPF)
  const other = formatCpf(cpf('123456789'))
  it('troca cada trecho por um marcador e deixa o resto igual', () => {
    const text = `cliente ${cpfText}, ok`
    expect(redact(text, find(text, ALL))).toBe('cliente [CPF-1], ok')
  })
  it('o mesmo valor ganha o mesmo número, mesmo com outra formatação; outro valor, outro número', () => {
    const text = `${cpfText} / ${VALID_CPF} / ${other}`
    expect(redact(text, find(text, ALL))).toBe('[CPF-1] / [CPF-1] / [CPF-2]')
  })
  it('trechos sobrepostos viram um marcador só, o do maior', () => {
    expect(redact('abcdefgh', [{ kind: 'phone', start: 2, end: 4 }, { kind: 'address', start: 1, end: 7 }])).toBe('a[ADDRESS-1]h')
  })
  it('o filtro ignora os marcadores: nem termo, nem pessoa', () => {
    expect(detect('[HEALTH-1] [NAME-1] [CPF-1]', ALL, { mode: 'strict' })).toEqual([])
    expect(detect('[NAME-1] é católico', ['religion'])).toEqual(['religion'])
    expect(detect('o caso de [NAME-1] com câncer', ['health'])).toEqual([])
  })
})

describe('código de revisão', () => {
  const text = `O colaborador ${formatCpf(VALID_CPF)} tem diabetes.`
  const code = (t) => reviewCode(t, find(t, ALL), SALT)
  it('o mesmo prompt dá o mesmo código; outro valor ou um achado a mais, outro código', () => {
    expect(code(text)).toMatch(/^[0-9A-Z]{4}$/)
    expect(code(text)).toBe(code(text))
    expect(code(text.replace(formatCpf(VALID_CPF), formatCpf(cpf('123456789'))))).not.toBe(code(text))
    expect(code(`${text} ana@empresa.com`)).not.toBe(code(text))
  })
  it('ordem e formatação não importam', () => {
    expect(code(`O colaborador ${VALID_CPF} tem   diabetes.`)).toBe(code(text))
    expect(code(`Tem diabetes o colaborador ${VALID_CPF}.`)).toBe(code(text))
  })
  it('depende do sal', () => {
    expect(reviewCode(text, find(text, ALL), 'ff'.repeat(16))).not.toBe(code(text))
  })
  it('readReview: no começo, sem diferença de maiúsculas', () => {
    expect(readReview('#revisado-ab12 texto')).toEqual({ code: 'AB12', end: 14 })
    expect(readReview('  #Reviewed-XY34 text')?.code).toBe('XY34')
    expect(readReview('texto #revisado-AB12')).toBeNull()
    expect(readReview('#revisado-AB123')).toBeNull()
  })
})

describe('decide: as duas saídas', () => {
  const config = { kinds: DEFAULT_KINDS, lang: 'pt', files: true, mode: 'context', copy: false, review: true, salt: SALT }
  const prompt = `O colaborador ${formatCpf(VALID_CPF)} tem diabetes.`
  it('barra com a versão mascarada e o código', () => {
    const v = decide({ prompt }, config, NOW)
    expect(v.kinds).toEqual(['cpf', 'health'])
    expect(v.redacted).toBe('O colaborador [CPF-1] tem [HEALTH-1].')
    expect(v.code).toMatch(/^[0-9A-Z]{4}$/)
  })
  it('com o código certo, passa; com o errado, barra e a mensagem traz o certo', () => {
    const { code } = decide({ prompt }, config, NOW)
    expect(decide({ prompt: `#revisado-${code} ${prompt}` }, config, NOW)).toEqual({ reviewed: true, kinds: ['cpf', 'health'] })
    const wrong = decide({ prompt: `#revisado-ZZZZ ${prompt}` }, config, NOW)
    expect(wrong.code).toBe(code)
    // A versão mascarada não leva o código errado.
    expect(wrong.redacted).toBe('O colaborador [CPF-1] tem [HEALTH-1].')
  })
  it('segredo nunca é liberado pelo código: só o mascarar', () => {
    const key = ['gh', 'p_', 'a1B2c3D4e5F6g7H8i9J0k1L2m3N4o5P6q7R8'].join('')
    const v = decide({ prompt: `use ${key}` }, config, NOW)
    expect(v.code).toBeNull()
    expect(v.redacted).toBe('use [SECRET-1]')
    const msg = blockMessage(v.kinds, 'pt', { ...v, copied: false })
    expect(msg).not.toContain('#revisado')
    expect(msg).toContain('só a versão mascarada')
  })
  it('sem sal ou com o "eu revisei" desligado, não oferece o código', () => {
    expect(decide({ prompt }, { ...config, salt: null }, NOW).code).toBeNull()
    expect(decide({ prompt }, { ...config, review: false }, NOW).code).toBeNull()
  })
  it('no modo estrito, o termo sozinho barra', () => {
    expect(decide({ prompt: 'Explique o tratamento de diabetes.' }, config, NOW)).toBeNull()
    expect(decide({ prompt: 'Explique o tratamento de diabetes.' }, { ...config, mode: 'strict' }, NOW)?.kinds).toEqual(['health'])
  })
})

describe('mensagem do bloqueio', () => {
  it('agrupa os sensíveis e nunca mostra o termo', () => {
    const msg = blockMessage(['cpf', 'health', 'religion', 'minor'], 'pt', { redacted: '[CPF-1]', code: 'AB12', copied: true })
    expect(msg).toContain('CPF, dado sensível (saúde, religião) e dado de criança ou adolescente')
    expect(msg).toContain('já está na área de transferência')
    expect(msg).toContain('#revisado-AB12')
    expect(blockMessage(['health'], 'en', { redacted: 'x', code: 'AB12' })).toContain('#reviewed-AB12')
    expect(SENSITIVE_KINDS.every((k) => !blockMessage([k], 'pt', { redacted: '' }).includes('undefined'))).toBe(true)
  })
  it('corta a versão mascarada longa no stderr', () => {
    const msg = blockMessage(['cpf'], 'pt', { redacted: 'x'.repeat(5000), code: null, copied: true })
    expect(msg.length).toBeLessThan(2500)
    expect(msg).toContain('(continua na área de transferência)')
  })
})

describe('copyRedacted', () => {
  it('chama o PowerShell (-STA, sem perfil) e manda o texto em Base64 pela entrada padrão', () => {
    if (process.platform !== 'win32') return
    let args
    let written
    const fake = (cmd, a) => {
      args = [cmd, ...a]
      const handlers = {}
      const child = {
        on: (ev, fn) => (handlers[ev] = fn),
        kill: () => {},
        stdin: { on: () => {}, end: (data) => ((written = data), setImmediate(() => handlers.exit(0))) }
      }
      return child
    }
    return new Promise((resolve) => {
      copyRedacted('olá [CPF-1]', (ok) => {
        expect(ok).toBe(true)
        expect(args.slice(0, 4)).toEqual(['powershell.exe', '-NoProfile', '-NonInteractive', '-STA'])
        expect(Buffer.from(written, 'base64').toString('utf8')).toBe('olá [CPF-1]')
        resolve()
      }, fake)
    })
  })
  it('o script tira a cópia do histórico e da nuvem, sem Add-Type', () => {
    expect(CLIPBOARD_PS).toContain('ExcludeClipboardContentFromMonitorProcessing')
    expect(CLIPBOARD_PS).toContain('CanIncludeInClipboardHistory')
    expect(CLIPBOARD_PS).toContain('CanUploadToCloudClipboard')
    expect(CLIPBOARD_PS).not.toContain('Add-Type')
  })
})

describe('o código do próprio projeto', () => {
  // Os tipos novos, no modo com contexto, não podem barrar o código de um projeto comum (este).
  const NEW = DEFAULT_KINDS.filter((k) => !['cpf', 'cnpj', 'card', 'email', 'phone', 'secret'].includes(k))
  it('passa sem bloquear nada', () => {
    const root = fileURLToPath(new URL('../src/', import.meta.url))
    const files = readdirSync(root, { recursive: true }).filter((f) => /\.(ts|tsx|css)$/.test(f) && !/\.test\./.test(f))
    expect(files.length).toBeGreaterThan(20)
    const blocked = files.filter((f) => detect(readFileSync(join(root, f), 'utf8'), NEW, { now: NOW }).length > 0)
    expect(blocked).toEqual([])
  })
})
