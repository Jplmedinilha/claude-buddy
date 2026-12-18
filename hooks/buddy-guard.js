#!/usr/bin/env node
// Filtro de dados pessoais do Claude Buddy: hook `UserPromptSubmit` síncrono. Lê o prompt da entrada padrão e procura
// CPF, cartão, e-mail e telefone (os tipos ligados em `buddy-guard.json`, ao lado deste arquivo). Sem nada, sai com 0
// sem escrever nada. Achou: escreve no stderr o tipo do dado (nunca o valor), avisa o widget para o boneco reagir e sai
// com 2, e o Claude Code descarta o prompt. Na dúvida (entrada estranha, erro), bloqueia: o usuário vê o motivo.
// Cada bloqueio vira uma linha em `buddy-guard-log.jsonl` (a hora e os tipos, nunca o texto) para o contador da tela.
// Tudo acontece aqui, sem rede: funciona com o widget fechado, e o texto do prompt não vai a nenhum outro processo.
'use strict'

const fs = require('node:fs')
const http = require('node:http')
const path = require('node:path')

const KINDS = ['cpf', 'card', 'email', 'phone']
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

// As regras não têm quantificador aninhado ambíguo e os tamanhos são limitados: um prompt enorme é conferido em
// milissegundos, sem backtracking catastrófico.
const CPF_RE = /(?<![\d.-])\d{3}\.?\d{3}\.?\d{3}-?\d{2}(?![\d]|[.-]\d)/g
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

const digits = (s) => s.replace(/\D/g, '')
const some = (re, text, ok) => [...text.matchAll(re)].some(ok)

const DETECTORS = {
  cpf: (text) => some(CPF_RE, text, (m) => cpfOk(digits(m[0]))),
  card: (text) => some(CARD_RE, text, (m) => cardOk(digits(m[0]))),
  email: (text) => some(EMAIL_RE, text, (m) => !EXAMPLE_DOMAIN.test(m[1])),
  phone: (text) => some(PHONE_RE, text, () => true)
}

/** Os tipos de dado (de `kinds`) achados em `text`, na ordem de `KINDS`. */
function detect(text, kinds) {
  return KINDS.filter((k) => kinds.includes(k) && DETECTORS[k](text))
}

// ---------- mensagens ----------

const NAMES = {
  pt: { cpf: 'CPF', card: 'número de cartão', email: 'e-mail', phone: 'telefone' },
  en: { cpf: 'a CPF number', card: 'a card number', email: 'an email address', phone: 'a phone number' }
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

/** Bloqueio por não ter conseguido conferir (entrada estranha, erro no filtro). */
function failMessage(lang) {
  return lang === 'pt'
    ? `Claude Buddy: o filtro de dados pessoais não conseguiu conferir este prompt, então ele não foi enviado.\n${HOW_TO_OFF.pt}\n`
    : `Claude Buddy: the personal data filter could not check this prompt, so it was not sent.\n${HOW_TO_OFF.en}\n`
}

// ---------- configuração ----------

/** Os tipos ligados e o idioma, gravados pelo widget. Ausente ou inválido: todos os tipos, em português. */
function readConfig(file) {
  try {
    const c = JSON.parse(fs.readFileSync(file, 'utf8'))
    const kinds = Array.isArray(c.kinds) ? KINDS.filter((k) => c.kinds.includes(k)) : DEFAULT_KINDS
    return { kinds, lang: c.lang === 'en' ? 'en' : 'pt' }
  } catch {
    return { kinds: DEFAULT_KINDS, lang: 'pt' }
  }
}

// ---------- registro ----------

/** Ao lado do hook: uma linha por prompt barrado, com a hora e os tipos. Nunca o texto nem o valor. */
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
    if (typeof event?.prompt !== 'string') return block(failMessage(config.lang))
    const found = detect(event.prompt, config.kinds)
    if (found.length === 0) {
      finished = true
      process.exitCode = 0
      return
    }
    block(blockMessage(found, config.lang))
    recordBlock(path.join(__dirname, LOG_NAME), found)
    // Sem `process.exit`: o processo termina sozinho depois do aviso, com o stderr já escrito.
    notify(event.session_id, configDir, () => {})
  })
}

if (require.main === module) main()

module.exports = { KINDS, DEFAULT_KINDS, LOG_NAME, detect, blockMessage, failMessage, readConfig, recordBlock }
