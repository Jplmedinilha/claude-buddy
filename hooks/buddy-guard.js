#!/usr/bin/env node
// Filtro de dados pessoais do Claude Buddy, um hook síncrono do Claude Code com dois papéis:
// - `UserPromptSubmit`: lê o prompt da entrada padrão e procura CPF, CNPJ, cartão, e-mail, telefone e segredos (os tipos
//   ligados em `buddy-guard.json`, ao lado deste arquivo). Sem nada, sai com 0 sem escrever nada. Achou: escreve no stderr
//   o tipo do dado (nunca o valor), avisa o widget para o boneco reagir e sai com 2, e o Claude Code descarta o prompt.
// - `PreToolUse` (Read e Grep): barra a leitura de arquivos que costumam guardar segredos (`.env`, chaves privadas,
//   credenciais). O motivo vai para o Claude (é assim que o código 2 funciona nesse evento): só o nome do arquivo.
// Na dúvida (entrada estranha, erro), bloqueia: o usuário vê o motivo.
// Cada bloqueio vira uma linha em `buddy-guard-log.jsonl` (a hora e os tipos, nunca o texto) para o contador da tela.
// Tudo acontece aqui, sem rede: funciona com o widget fechado, e o texto do prompt não vai a nenhum outro processo.
'use strict'

const fs = require('node:fs')
const http = require('node:http')
const path = require('node:path')

const KINDS = ['cpf', 'cnpj', 'card', 'email', 'phone', 'secret']
/** Sem configuração (ou com uma inválida), procura tudo: na dúvida, o dado não sai do computador. */
const DEFAULT_KINDS = KINDS
const PORT = Number(process.env.BUDDY_PORT) || 4747
const NOTIFY_TIMEOUT_MS = 500
/** Rede de segurança: entrada que não termina (ou aviso pendurado) não pode segurar o prompt até o timeout do Claude Code. */
const SAFETY_MS = 2000

// ---------- detectores ----------

/** Dígitos verificadores do CPF. Sequências repetidas passam na conta, mas não são CPF de ninguém. */
function cpfOk(d) {
  if (/^(\d)\1{10}$/.test(d)) return false
  for (let n = 9; n < 11; n++) {
    let sum = 0
    for (let i = 0; i < n; i++) sum += Number(d[i]) * (n + 1 - i)
    if (((sum * 10) % 11) % 10 !== Number(d[n])) return false
  }
  return true
}

/**
 * Dígitos verificadores do CNPJ, numérico ou alfanumérico (a Receita emite os dois desde julho de 2026). Cada caractere
 * vale o código ASCII menos 48: os dígitos continuam valendo o que valem e `A` vale 17.
 */
function cnpjOk(c) {
  if (/^(.)\1{13}$/.test(c)) return false
  const value = (ch) => ch.charCodeAt(0) - 48
  for (const n of [12, 13]) {
    let sum = 0
    for (let i = 0; i < n; i++) sum += value(c[i]) * [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2][i + 13 - n]
    const r = sum % 11
    if ((r < 2 ? 0 : 11 - r) !== Number(c[n])) return false
  }
  return true
}

function luhnOk(d) {
  let sum = 0
  for (let i = 0; i < d.length; i++) {
    let n = Number(d[d.length - 1 - i])
    if (i % 2 === 1) n = n * 2 > 9 ? n * 2 - 9 : n * 2
    sum += n
  }
  return sum % 10 === 0
}

/** Prefixo e tamanhos de cada bandeira: o Luhn sozinho aceita 1 número qualquer em 10. */
const BRANDS = [
  [/^4/, [13, 16, 19]], //                Visa (e boa parte do Elo)
  [/^(5[0-5]|2[2-7])/, [16]], //          Mastercard, Elo (50…)
  [/^3[47]/, [15]], //                    Amex
  [/^3[0689]/, [14, 15, 16]], //          Diners
  [/^35/, [16, 17, 18, 19]], //           JCB
  [/^6/, [16, 17, 18, 19]] //             Discover, Elo, Hipercard
]
const cardOk = (d) =>
  !/^(\d)\1+$/.test(d) && BRANDS.some(([re, lengths]) => re.test(d) && lengths.includes(d.length)) && luhnOk(d)

/** Domínios reservados para exemplo (RFC 2606/6761): aparecem em documentação e testes. */
const EXAMPLE_DOMAIN = /(^|\.)(example\.(com|net|org)|example|test|invalid|localhost)$/i

// As regras não têm quantificador aninhado ambíguo e os tamanhos são limitados; as que começam por um prefixo só começam
// no início de uma palavra (lookbehind). Um prompt enorme é conferido em milissegundos, sem backtracking catastrófico.
const CPF_RE = /(?<![\d.-])\d{3}\.?\d{3}\.?\d{3}-?\d{2}(?![\d]|[.-]\d)/g
// O CNPJ alfanumérico usa só maiúsculas e dígitos; os dois últimos são sempre dígitos.
const CNPJ_RE = /(?<![\w./-])[0-9A-Z]{2}\.?[0-9A-Z]{3}\.?[0-9A-Z]{3}\/?[0-9A-Z]{4}-?\d{2}(?![\w]|[./-]\w)/g
const CARD_RE = /(?<!\d[ -]?)\d(?:[ -]?\d){12,18}(?![ -]?\d)/g
// Começa só no início da parte local: sem isso, cada posição de um texto longo tentaria 64 caracteres antes de desistir.
const EMAIL_RE = /(?<![A-Za-z0-9._%+-])[A-Za-z0-9._%+-]{1,64}@((?:[A-Za-z0-9-]{1,63}\.){1,8}[A-Za-z]{2,24})(?![A-Za-z0-9-])/g
const NUMBER = '(?:9\\d{4}|[2-5]\\d{3})'
const PHONE_RE = new RegExp(
  [
    `\\+55[ -]?\\(?[1-9]{2}\\)?[ -]?${NUMBER}[ -]?\\d{4}`, //  +55 11 98765-4321
    `\\([1-9]{2}\\)[ -]?${NUMBER}[ -]?\\d{4}`, //             (11) 98765-4321
    `(?:[1-9]{2}[ -])?${NUMBER}-\\d{4}` //                    11 98765-4321, 98765-4321
  ]
    // Nem colado a outro grupo de dígitos: `4111-1111-1111-1111` é cartão, não telefone.
    .map((p) => `(?<![\\w+.-])${p}(?![ -]?\\d)`)
    .join('|'),
  'g'
)

/** Segredos com formato fixo: prefixo conhecido e tamanho mínimo. Cada um começa só no início de uma palavra. */
const SECRET_RE = new RegExp(
  [
    '-----BEGIN (?:[A-Z]{1,10} ){0,3}PRIVATE KEY-----', //       chave privada (RSA, EC, OpenSSH, PKCS#8)
    '(?<![A-Z0-9])(?:AKIA|ASIA)[A-Z0-9]{16}(?![A-Z0-9])', //     AWS access key
    '(?<![\\w-])gh[pousr]_[A-Za-z0-9]{36,255}(?![\\w-])', //     GitHub
    '(?<![\\w-])github_pat_[A-Za-z0-9_]{22,255}', //             GitHub (fine-grained)
    '(?<![\\w-])glpat-[A-Za-z0-9_-]{20,255}', //                 GitLab
    '(?<![\\w-])sk-[A-Za-z0-9_-]{32,255}', //                    Anthropic (sk-ant-…), OpenAI (sk-proj-…)
    '(?<![\\w-])xox[abposr]-[A-Za-z0-9-]{10,255}', //            Slack
    '(?<![\\w-])AIza[0-9A-Za-z_-]{35}(?![\\w-])', //             Google
    '(?<![\\w-])(?:sk|rk)_live_[0-9A-Za-z]{24,255}', //          Stripe
    '(?<![\\w-])npm_[A-Za-z0-9]{36}(?![\\w-])', //               npm
    '(?<![\\w-])eyJ[\\w-]{10,4096}\\.eyJ[\\w-]{10,4096}\\.[\\w-]{10,4096}', // JWT
    'AccountKey=[A-Za-z0-9+/]{40,200}={0,2}' //                  Azure Storage
  ].join('|'),
  'g'
)
/** As chaves de exemplo da documentação (`AKIAIOSFODNN7EXAMPLE`) não são segredo de ninguém. */
const EXAMPLE_SECRET = /example/i

const digits = (s) => s.replace(/\D/g, '')

/** Cada tipo: a regra que acha candidatos e a conferência que separa o dado de verdade do número parecido. */
const DETECTORS = {
  cpf: [CPF_RE, (m) => cpfOk(digits(m))],
  cnpj: [
    CNPJ_RE,
    (m) => {
      const c = m.replace(/[./-]/g, '')
      // Com letras, só formatado: 14 maiúsculas e dígitos soltos são um identificador qualquer muitas vezes.
      return (/^\d+$/.test(c) || m !== c) && cnpjOk(c)
    }
  ],
  card: [CARD_RE, (m) => cardOk(digits(m))],
  email: [EMAIL_RE, (m, groups) => !EXAMPLE_DOMAIN.test(groups[1])],
  phone: [PHONE_RE, () => true],
  secret: [SECRET_RE, (m) => !EXAMPLE_SECRET.test(m)]
}

/**
 * Os trechos achados em `text` (só dos tipos de `kinds`), na ordem de `KINDS` e, dentro de cada tipo, do texto. `start`
 * e `end` são posições em `text`: servem para mascarar o trecho sem devolver o valor a ninguém.
 */
function find(text, kinds) {
  const out = []
  for (const kind of KINDS) {
    if (!kinds.includes(kind)) continue
    const [re, ok] = DETECTORS[kind]
    for (const m of text.matchAll(re)) {
      if (ok(m[0], m)) out.push({ kind, start: m.index, end: m.index + m[0].length })
    }
  }
  return out
}

/** Os tipos de dado (de `kinds`) achados em `text`, na ordem de `KINDS`. */
function detect(text, kinds) {
  const found = new Set(find(text, kinds).map((s) => s.kind))
  return KINDS.filter((k) => found.has(k))
}

// ---------- arquivos sensíveis ----------

/** Variações do `.env` que existem para ser lidas: modelos sem os valores de verdade. */
const ENV_TEMPLATE = /^\.env\.(example|sample|template|dist|defaults?)$/i
const SECRET_FILES = new Set(['id_rsa', 'id_dsa', 'id_ecdsa', 'id_ed25519', '.git-credentials', '.netrc', '_netrc', '.pgpass'])
const SECRET_EXTENSIONS = new Set(['.pem', '.key', '.p12', '.pfx', '.jks', '.keystore', '.kdbx', '.ppk'])

/** O arquivo costuma guardar segredos? Só pelo nome: o conteúdo nunca é lido aqui. */
function isSecretFile(filePath) {
  if (typeof filePath !== 'string' || filePath.length === 0) return false
  const name = filePath.replaceAll('\\', '/').replace(/\/+$/, '').split('/').pop().toLowerCase()
  if (name === '.env' || (name.startsWith('.env.') && !ENV_TEMPLATE.test(name))) return true
  if (SECRET_FILES.has(name) || /^\.?credentials(\.json)?$/.test(name)) return true
  return SECRET_EXTENSIONS.has(path.extname(name))
}

/** Os caminhos que a ferramenta vai ler: `file_path` no Read; `path` e `glob` no Grep. */
function toolPaths(toolInput) {
  if (typeof toolInput !== 'object' || toolInput === null) return []
  return [toolInput.file_path, toolInput.path, toolInput.glob].filter((p) => typeof p === 'string' && p.length > 0)
}

// ---------- mensagens ----------

const NAMES = {
  pt: {
    cpf: 'CPF',
    cnpj: 'CNPJ',
    card: 'número de cartão',
    email: 'e-mail',
    phone: 'telefone',
    secret: 'chave de API, token ou chave privada'
  },
  en: {
    cpf: 'a CPF number',
    cnpj: 'a CNPJ number',
    card: 'a card number',
    email: 'an email address',
    phone: 'a phone number',
    secret: 'an API key, token or private key'
  }
}
const AND = { pt: 'e', en: 'and' }
const HOW_TO_OFF = {
  pt: 'Para desligar o filtro: Configurações do Claude Buddy → Segurança → Filtro de dados pessoais.',
  en: 'To turn the filter off: Claude Buddy settings → Security → Personal data filter.'
}

const list = (items, lang) =>
  items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} ${AND[lang]} ${items[items.length - 1]}`

/** O que o usuário lê quando o prompt é barrado: o tipo do dado, nunca o valor. */
function blockMessage(found, lang) {
  const names = found.map((k) => NAMES[lang][k])
  return lang === 'pt'
    ? `Claude Buddy: prompt bloqueado. Ele parece ter ${list(names, lang)}. Nada foi enviado ao Claude: ` +
        `tire o dado e envie de novo.\n${HOW_TO_OFF.pt}\n`
    : `Claude Buddy: prompt blocked. It seems to contain ${list(names, lang)}. Nothing was sent to Claude: ` +
        `remove it and send again.\n${HOW_TO_OFF.en}\n`
}

/**
 * O que o Claude lê quando a leitura de um arquivo é barrada (no `PreToolUse`, o stderr vai para o modelo): o nome do
 * arquivo e o que fazer, nunca o conteúdo.
 */
function fileMessage(file, lang) {
  const name = path.basename(file.replaceAll('\\', '/'))
  return lang === 'pt'
    ? `Claude Buddy: leitura de "${name}" bloqueada. Esse arquivo costuma guardar senhas ou chaves, e o filtro de ` +
        'arquivos sensíveis do usuário não deixa o conteúdo sair do computador. Não tente ler o arquivo de outro jeito: ' +
        'peça ao usuário o que precisar dele, sem os valores secretos.\n'
    : `Claude Buddy: reading "${name}" was blocked. This file usually holds passwords or keys, and the user's ` +
        "sensitive files filter keeps its contents on this computer. Don't try to read it another way: ask the user " +
        'for what you need from it, without the secret values.\n'
}

/** Bloqueio por não ter conseguido conferir (entrada estranha, erro no filtro). */
function failMessage(lang) {
  return lang === 'pt'
    ? `Claude Buddy: o filtro de dados pessoais não conseguiu conferir este prompt, então ele não foi enviado.\n${HOW_TO_OFF.pt}\n`
    : `Claude Buddy: the personal data filter could not check this prompt, so it was not sent.\n${HOW_TO_OFF.en}\n`
}

// ---------- configuração ----------

/**
 * Os tipos ligados, o idioma e se os arquivos sensíveis são barrados, gravados pelo widget. Ausente ou inválido: todos os
 * tipos e os arquivos, em português.
 */
function readConfig(file) {
  try {
    const c = JSON.parse(fs.readFileSync(file, 'utf8'))
    const kinds = Array.isArray(c.kinds) ? KINDS.filter((k) => c.kinds.includes(k)) : DEFAULT_KINDS
    return { kinds, lang: c.lang === 'en' ? 'en' : 'pt', files: c.files !== false }
  } catch {
    return { kinds: DEFAULT_KINDS, lang: 'pt', files: true }
  }
}

// ---------- registro ----------

/** Ao lado do hook: uma linha por bloqueio, com a hora e os tipos (`file` para arquivo). Nunca o texto nem o valor. */
const LOG_NAME = 'buddy-guard-log.jsonl'

/** Anota um bloqueio para o contador da tela. Falhar aqui não muda nada: o prompt já está barrado. */
function recordBlock(file, found, at = Date.now()) {
  try {
    fs.appendFileSync(file, `${JSON.stringify({ at, kinds: found })}\n`)
  } catch {
    // pasta sem escrita: o contador só deixa de contar este
  }
}

// ---------- hook ----------

/** Avisa o widget para o boneco reagir. Só o evento, a sessão e a conta: nada do prompt. Widget fechado: nada acontece. */
function notify(sessionId, configDir, done) {
  if (typeof sessionId !== 'string' || sessionId.length === 0) return done()
  const body = JSON.stringify({ hook_event_name: 'PromptBlocked', session_id: sessionId, config_dir: configDir })
  const req = http.request(
    {
      host: '127.0.0.1',
      port: PORT,
      path: '/event',
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body) },
      timeout: NOTIFY_TIMEOUT_MS
    },
    (res) => {
      res.resume()
      res.on('end', done)
    }
  )
  req.on('timeout', () => req.destroy())
  req.on('error', done)
  req.end(body)
}

/**
 * O que fazer com um evento do Claude Code: `null` deixa passar; `{ message, kinds }` barra, com o texto do stderr e o
 * que vai para o registro. Evento que não dá para conferir barra com a mensagem de falha.
 */
function decide(event, config) {
  if (event?.hook_event_name === 'PreToolUse') {
    if (!config.files) return null
    const file = toolPaths(event.tool_input).find(isSecretFile)
    return file ? { message: fileMessage(file, config.lang), kinds: ['file'] } : null
  }
  if (typeof event?.prompt !== 'string') return { message: failMessage(config.lang), kinds: null }
  const found = detect(event.prompt, config.kinds)
  return found.length > 0 ? { message: blockMessage(found, config.lang), kinds: found } : null
}

function main() {
  const config = readConfig(path.join(__dirname, 'buddy-guard.json'))
  /** Pasta da conta que instalou o hook: o widget segue uma conta de cada vez. */
  const configDir = process.argv[2] || undefined
  let finished = false
  const block = (message) => {
    if (finished) return
    finished = true
    process.exitCode = 2
    process.stderr.write(message)
  }
  setTimeout(() => {
    block(failMessage(config.lang))
    process.exit(2)
  }, SAFETY_MS).unref()
  process.on('uncaughtException', () => {
    block(failMessage(config.lang))
    process.exit(2)
  })

  let input = ''
  process.stdin.setEncoding('utf8')
  process.stdin.on('data', (chunk) => {
    input += chunk
  })
  process.stdin.on('error', () => block(failMessage(config.lang)))
  process.stdin.on('end', () => {
    let event
    try {
      event = JSON.parse(input)
    } catch {
      return block(failMessage(config.lang))
    }
    const verdict = decide(event, config)
    if (!verdict) {
      finished = true
      process.exitCode = 0
      return
    }
    block(verdict.message)
    if (!verdict.kinds) return
    recordBlock(path.join(__dirname, LOG_NAME), verdict.kinds)
    // Sem `process.exit`: o processo termina sozinho depois do aviso, com o stderr já escrito.
    notify(event.session_id, configDir, () => {})
  })
}

if (require.main === module) main()

module.exports = {
  KINDS,
  DEFAULT_KINDS,
  LOG_NAME,
  find,
  detect,
  decide,
  isSecretFile,
  blockMessage,
  fileMessage,
  failMessage,
  readConfig,
  recordBlock
}
