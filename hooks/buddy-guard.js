#!/usr/bin/env node
// Filtro de dados pessoais do Claude Buddy, um hook síncrono do Claude Code com dois papéis:
// - `UserPromptSubmit`: lê o prompt da entrada padrão e procura os tipos ligados em `buddy-guard.json` (ao lado deste
//   arquivo): dados pessoais com formato (CPF, RG, e-mail, endereço, IP…), segredos, dados sensíveis da LGPD (saúde,
//   religião, origem racial…) e de crianças. Sem nada, sai com 0 sem escrever nada. Achou: escreve no stderr o tipo do
//   dado (nunca o valor), a versão mascarada do prompt (copiada para a área de transferência) e o código de revisão, avisa
//   o widget para o boneco reagir e sai com 2, e o Claude Code descarta o prompt.
// - `PreToolUse` (Read e Grep): barra a leitura de arquivos que costumam guardar segredos (`.env`, chaves privadas,
//   credenciais). O motivo vai para o Claude (é assim que o código 2 funciona nesse evento): só o nome do arquivo.
// Na dúvida (entrada estranha, erro), bloqueia: o usuário vê o motivo.
// Cada bloqueio (e cada liberação pelo código de revisão) vira uma linha em `buddy-guard-log.jsonl`: a hora, os tipos e a
// ação, nunca o texto. Tudo acontece aqui, sem rede: funciona com o widget fechado, e o texto do prompt não vai a nenhum
// outro processo. A única cópia é a versão mascarada, para a área de transferência, fora do histórico e da nuvem.
'use strict'

const fs = require('node:fs')
const http = require('node:http')
const path = require('node:path')
const crypto = require('node:crypto')
const childProcess = require('node:child_process')

/** Dados pessoais com formato (e os segredos), na ordem da tela. */
const PERSONAL_KINDS = [
  'cpf',
  'cnpj',
  'rg',
  'card',
  'email',
  'phone',
  'name',
  'birth',
  'address',
  'ip',
  'location',
  'cookie',
  'income',
  'secret'
]
/** Dados sensíveis da LGPD (art. 5º, II). */
const SENSITIVE_KINDS = ['health', 'religion', 'ethnicity', 'politics', 'union', 'genetic', 'biometric', 'sexual']
const KINDS = [...PERSONAL_KINDS, ...SENSITIVE_KINDS, 'minor']
/** Nome e sobrenome aparecem em todo commit, fixture e e-mail colado: só com o usuário pedindo. */
const OFF_BY_DEFAULT = ['name']
/** Sem configuração (ou com uma inválida), procura quase tudo: na dúvida, o dado não sai do computador. */
const DEFAULT_KINDS = KINDS.filter((k) => !OFF_BY_DEFAULT.includes(k))
/** O "eu revisei" não libera estes: chave e token nunca deveriam ir ao Claude. Para eles, só o mascarar. */
const UNREVIEWABLE = ['secret']
const MODES = ['context', 'strict']
const PORT = Number(process.env.BUDDY_PORT) || 4747
const NOTIFY_TIMEOUT_MS = 500
/**
 * O PowerShell da área de transferência tem até isto; depois, a mensagem diz que não copiou. Abrir o PowerShell e o
 * Windows Forms leva de 2,6 a 3 s numa máquina com antivírus corporativo (medido em 18/12/2026).
 */
const COPY_TIMEOUT_MS = 5000
/**
 * Rede de segurança: entrada que não termina (ou aviso pendurado) não pode segurar o prompt até o timeout do Claude Code
 * (10 s), que o deixaria passar. Cabe a cópia, e sobra folga para o `node` abrir (até 2 s com antivírus).
 */
const SAFETY_MS = 6000
/** A versão mascarada no stderr é cortada aqui; a área de transferência leva o texto inteiro. */
const SHOWN_MAX = 1500

// ---------- texto: normalização e palavras ----------

const foldCache = new Map()
/** Uma letra sem acento e minúscula, com o mesmo tamanho: as posições continuam valendo no texto original. */
function fold(c) {
  let out = foldCache.get(c)
  if (out === undefined) {
    const lower = c.toLowerCase()
    const base = lower.length === 1 ? lower : c
    const bare = base.normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    out = bare.length === 1 ? bare : base
    foldCache.set(c, out)
  }
  return out
}

/** O texto sem acentos e em minúsculas, com o mesmo tamanho (`Católica` → `catolica`). */
function normalize(text) {
  const lower = text.toLowerCase()
  // Quase sempre o tamanho fica igual; a exceção (`İ` vira dois caracteres) vai letra a letra.
  const base = lower.length === text.length ? lower : text.replace(/[A-Z]+/g, (s) => s.toLowerCase())
  return base.replace(/[\u00c0-\uffff]/g, fold)
}

const isUpper = (c) => {
  const code = c.charCodeAt(0)
  return code < 128 ? code >= 65 && code <= 90 : c !== c.toLowerCase()
}
const isLower = (c) => {
  const code = c.charCodeAt(0)
  return code < 128 ? code >= 97 && code <= 122 : c !== c.toUpperCase()
}

/**
 * As palavras do texto, já normalizadas, com a posição de cada uma. Separa `snake_case` e `camelCase` (`healthCheck` →
 * `health`, `check`), mas não siglas (`PcD`, `HIV`).
 */
function tokens(text, norm = normalize(text)) {
  const out = []
  for (const m of text.matchAll(/[\p{L}\p{N}]+/gu)) {
    const w = m[0]
    const low = norm.slice(m.index, m.index + w.length)
    // Palavra sem maiúscula nem acento (a maioria) não tem o que separar.
    if (w === low) {
      out.push({ word: low, start: m.index, end: m.index + w.length })
      continue
    }
    let from = 0
    for (let i = 1; i < w.length - 1; i++) {
      // Nova palavra: maiúscula seguida de minúscula, depois de minúscula (`healthCheck`) ou de sigla (`HTTPServer`).
      if (!isUpper(w[i]) || !isLower(w[i + 1])) continue
      if (isLower(w[i - 1]) || (isUpper(w[i - 1]) && i - from > 1)) {
        out.push({ word: norm.slice(m.index + from, m.index + i), start: m.index + from, end: m.index + i })
        from = i
      }
    }
    out.push({ word: norm.slice(m.index + from, m.index + w.length), start: m.index + from, end: m.index + w.length })
  }
  return out
}

/** O índice da primeira palavra que termina depois de `pos` (busca binária). */
function tokenAt(toks, pos) {
  let lo = 0
  let hi = toks.length
  while (lo < hi) {
    const mid = (lo + hi) >> 1
    if (toks[mid].end <= pos) lo = mid + 1
    else hi = mid
  }
  return lo
}

// ---------- detectores com formato ----------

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

/**
 * RG: só o de São Paulo (8 dígitos e o verificador) tem uma conta pública; os outros estados valem só pelo rótulo.
 * `X` vale 10.
 */
function rgOk(raw) {
  const c = raw.replace(/[.-]/g, '')
  if (/^(\d)\1+$/.test(c)) return false
  if (c.length !== 9) return true
  let sum = 0
  for (let i = 0; i < 8; i++) sum += Number(c[i]) * (i + 2)
  const dv = (11 - (sum % 11)) % 11
  return c[8] === 'x' ? dv === 10 : dv === Number(c[8])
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

/** IPv4 de alguém: fora das faixas privadas, de loopback, link-local, CGNAT, documentação, testes e multicast. */
function publicV4(p) {
  const [a, b, c] = p
  if (a === 0 || a === 10 || a === 127 || a >= 224) return false
  if (a === 100 && b >= 64 && b <= 127) return false
  if (a === 169 && b === 254) return false
  if (a === 172 && b >= 16 && b <= 31) return false
  if (a === 192 && b === 168) return false
  if (a === 192 && b === 0 && (c === 0 || c === 2)) return false
  if (a === 198 && (b === 18 || b === 19)) return false
  if (a === 198 && b === 51 && c === 100) return false
  if (a === 203 && b === 0 && c === 113) return false
  return true
}

/** IPv6 global (2000::/3), fora da faixa de documentação (2001:db8::/32). `::1`, `fe80::` e `fc00::` ficam de fora. */
function publicV6(s) {
  const halves = s.split('::')
  if (halves.length > 2) return false
  const parts = halves.map((h) => (h === '' ? [] : h.split(':')))
  const count = parts[0].length + (parts[1]?.length ?? 0)
  if (halves.length === 1 ? count !== 8 : count > 7) return false
  if (![...parts[0], ...(parts[1] ?? [])].every((g) => /^[0-9a-f]{1,4}$/i.test(g))) return false
  if (parts[0].length === 0) return false
  const first = Number.parseInt(parts[0][0], 16)
  if (first < 0x2000 || first > 0x3fff) return false
  return !(first === 0x2001 && Number.parseInt(parts[0][1] ?? '0', 16) === 0xdb8)
}

// As regras não têm quantificador aninhado ambíguo e os tamanhos são limitados; as que começam por um prefixo só começam
// no início de uma palavra (lookbehind). Um prompt enorme é conferido em milissegundos, sem backtracking catastrófico.
const CPF_RE = /(?<![\d.-])\d{3}\.?\d{3}\.?\d{3}-?\d{2}(?![\d]|[.-]\d)/g
// O CNPJ alfanumérico usa só maiúsculas e dígitos; os dois últimos são sempre dígitos.
const CNPJ_RE = /(?<![\w./-])[0-9A-Z]{2}\.?[0-9A-Z]{3}\.?[0-9A-Z]{3}\/?[0-9A-Z]{4}-?\d{2}(?![\w]|[./-]\w)/g
// No texto normalizado. Só com o rótulo: sem ele, 9 dígitos são um número qualquer.
const RG_RE =
  /(?<![a-z0-9])(?:rg|r\.g\.|identidade|registro geral)(?![a-z])[^\d\n]{0,30}?(\d{1,2}\.?\d{3}\.?\d{3}-?[\dx])(?![\dx]|[a-z]|\.\d)/dg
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

const MONTHS = 'janeiro|fevereiro|marco|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro'
const DATE = `(\\d{1,2})[/.-](\\d{1,2})[/.-](\\d{4}|\\d{2})|(\\d{4})-(\\d{2})-(\\d{2})|(\\d{1,2})\\s+de\\s+(${MONTHS})\\s+de\\s+(\\d{4})`
// No texto normalizado: o rótulo e, logo depois, a data. Data solta não diz de quem é.
const BIRTH_RE = new RegExp(
  '(?<![a-z0-9])(?:nascid[oa]s?(?:\\s+(?:em|no dia|aos?|a))?|data\\s+de\\s+nasc(?:imento|\\.)?|dt[._\\s]*nasc(?:imento|\\.)?' +
    '|nascimento|dn|d\\.n\\.|born(?:\\s+on)?|dob|date\\s+of\\s+birth|birth\\s*date|birthday|aniversario)' +
    `[\\s:="'_-]{0,6}(${DATE})(?![\\d/.-]\\d)`,
  'dg'
)
// No texto original (precisa das maiúsculas do lugar): `natural de Campinas`, `nascida em Belo Horizonte/MG`.
const BIRTHPLACE_RE =
  /(?<!\p{L})(?:[Nn]atural de|[Nn]aturalidade:?|[Nn]ascid[oa] em)[ \t]+(\p{Lu}\p{Ll}{1,25}(?:[ \t]+(?:d[aeo]s?[ \t]+)?\p{Lu}\p{Ll}{1,25}){0,3}(?:[ \t]*[/-][ \t]*\p{Lu}{2}(?!\p{L}))?)/dgu
// Logradouro + nome com maiúscula (ou número) + número da casa. `rua` em texto comum não tem nem o nome nem o número.
const ADDRESS_RE =
  /(?<![\p{L}\p{N}])(?:[Rr]ua|RUA|[Aa]v\.|AV\.|[Aa]venida|AVENIDA|[Tt]ravessa|[Tt]v\.|[Aa]lameda|[Aa]l\.|[Ee]strada|[Rr]odovia|[Pp]ra[çc]a|[Ll]argo|[Vv]iela)[ \t]+(?:d[aeo]s?[ \t]+)?[\p{Lu}\d][\p{L}\d.'-]{0,30}(?:[ \t]+(?:(?:d[aeo]s?|e)[ \t]+)?[\p{Lu}\d][\p{L}\d.'-]{0,30}){0,5}[ \t]*,?[ \t]*(?:n[º°o]?\.?[ \t]*)?\d{1,5}(?![\d]|[.,]\d)(?:[ \t]*,?[ \t]*(?:ap(?:to|artamento)?|bloco|bl|casa|sala|conj(?:unto)?)\.?[ \t]*\d{1,5}[A-Za-z]?(?![\p{L}\d]))?/gu
// CEP: formatado, perto de logradouro, bairro ou cidade; só com números, logo depois do rótulo `CEP`.
const CEP_RE = /(?<![\d-])\d{5}-\d{3}(?![\d-])/g
const CEP_LABELED_RE = /(?<![a-z])cep[\s:.#nº°-]{0,5}(\d{8})(?!\d)/dg
const PLACE_WORDS_RE = /(?<![a-z])(?:cep|rua|av|avenida|bairro|cidade|travessa|alameda|estrada|rodovia|logradouro|endereco|praca|municipio)(?![a-z])/
const IPV4_RE =
  /(?<![\w.])(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)(?:\.(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)){3}(?!\w|\.\d)/g
const IPV6_RE = /(?<![\w:.])[0-9a-fA-F]{1,4}(?::[0-9a-fA-F]{0,4}){2,7}(?![\w:])/g
/** `versão 1.2.3.4` e `build 10.0.19045.1` são versões, não endereços. */
const VERSION_BEFORE = /(?:version|versao|vers|release|build|v|ver|rev|node|npm|python|java)[\s:=@-]{0,3}$/
const LOCATION_RE = /(?<![\w.-])(-?\d{1,2}\.\d{4,10})\s{0,3},\s{0,3}(-?\d{1,3}\.\d{4,10})(?!\d|\.\d)/g
const COOKIE_HEADER_RE = /(?<![\w-])(?:set-)?cookie[ \t]*:[ \t]*([^\n]{1,4096})/dgi
const COOKIE_NAME_RE =
  /(?<![\w.-])(?:JSESSIONID|PHPSESSID|ASP\.NET_SessionId|connect\.sid|laravel_session|_ga|_gid|_fbp|sessionid|session_id|csrftoken|sid)=([^\s;,'"&]{8,4096})/dgi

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

/** Os trechos de `re` em `text` que passam em `ok`; com `group`, o trecho é só aquele grupo (regra com a flag `d`). */
function scan(re, text, ok = () => true, group = 0) {
  const out = []
  for (const m of text.matchAll(re)) {
    if (!ok(m)) continue
    const [start, end] = group === 0 ? [m.index, m.index + m[0].length] : m.indices[group]
    out.push({ start, end })
  }
  return out
}

/** A idade (em anos completos) de quem nasceu na data achada, ou `null` se a data não existe. */
function ageFrom(m, now) {
  let d
  let mo
  let y
  // Grupos de `DATE` dentro de `BIRTH_RE`: 2-4 dd/mm/aaaa, 5-7 aaaa-mm-dd, 8-10 "3 de abril de 1990".
  if (m[2] !== undefined) [d, mo, y] = [Number(m[2]), Number(m[3]), Number(m[4])]
  else if (m[5] !== undefined) [y, mo, d] = [Number(m[5]), Number(m[6]), Number(m[7])]
  else [d, mo, y] = [Number(m[8]), MONTHS.split('|').indexOf(m[9]) + 1, Number(m[10])]
  const today = new Date(now)
  if (y < 100) y += y > today.getFullYear() % 100 ? 1900 : 2000
  if (mo < 1 || mo > 12 || d < 1 || d > 31) return null
  let age = today.getFullYear() - y
  if (today.getMonth() + 1 < mo || (today.getMonth() + 1 === mo && today.getDate() < d)) age--
  return age >= 0 && age < 130 ? age : null
}

// ---------- nomes ----------

// Prenomes comuns no Brasil (lista própria, sem acento). Basta para dar contexto aos dados sensíveis e, com o tipo
// `name` ligado, para achar nome e sobrenome. Nome raro passa: é uma heurística.
const FIRST_NAMES = new Set(
  (
    'ana maria jose joao antonio francisco carlos paulo pedro lucas luiz luis marcos gabriel rafael daniel marcelo bruno ' +
    'eduardo felipe raimundo rodrigo manoel manuel mateus matheus andre fernando fabio leonardo gustavo guilherme leandro ' +
    'tiago thiago anderson ricardo jorge alexandre roberto edson sergio diego vitor victor sebastiao renato claudio ' +
    'joaquim geraldo adriano luciano julio juliano renan alan allan vinicius samuel davi david henrique igor caio ' +
    'enzo arthur artur heitor bernardo miguel benicio theo teo noah lorenzo murilo nicolas otavio bento ' +
    'caua kaique kaua emanuel benjamin isaac ian yuri wellington washington wagner william willian everton evandro ' +
    'marcio mauricio mauro moises nelson osvaldo oswaldo otavio patrick raul reinaldo ronaldo rogerio rubens silvio ' +
    'valter walter vagner wesley alberto alfredo alvaro amauri angelo antonio aparecido armando augusto benedito ' +
    'celso cesar cicero claudinei cleber cristiano danilo denis douglas edilson edmilson edvaldo elias emerson enrique ' +
    'erick erik fabricio flavio francisco frederico gilberto gilmar gilson hugo humberto jair jefferson joel jonas ' +
    'jonathan josue juan juliano kleber laerte lauro leonel lucio luciano marcelo mario milton nilton nivaldo olavo ' +
    'orlando paulo pablo regis ricardo robson rodolfo romulo sandro saulo severino thales tales ulisses valdir ' +
    'vanderlei vicente wilson zeca joana mariana juliana adriana fernanda patricia aline camila amanda bruna jessica ' +
    'leticia luciana vanessa sandra simone gabriela marcia beatriz larissa daniela debora carla cristina rosana ' +
    'rosangela raquel renata tatiana tania vera viviane vivian alessandra andreia andrea angela aparecida barbara ' +
    'bianca carolina caroline catarina cecilia clara claudia cleide cristiane denise eliane elaine eliana elisa ' +
    'elizabete fabiana fatima flavia francisca gisele graziela helena heloisa ingrid isabel isabela isabella isadora ' +
    'ivone jaqueline jacqueline joice josiane julia juliane karina karen katia kelly laura lais lara lidia ligia lilian ' +
    'livia lorena lucia luana luiza luisa madalena manuela marcela margarete marina marta michele michelle milena ' +
    'monica nadia natalia nathalia neide nicole noemi olivia paloma paola pamela paula priscila priscilla rafaela ' +
    'regina rita roberta rosa rosilene sabrina samara sara sarah silvia sofia sophia solange sonia stefany stephanie ' +
    'suelen sueli susana tereza teresa thais valeria valentina vitoria yasmin alice laura helena manuela agatha ' +
    'antonella cecilia eloa esther ester giovanna giovana heloise lavinia lorena luna maite melissa mirella nina ' +
    'pietra rebeca sophie ana clara gloria graca ines iracema irene iris joelma jordana josefa jussara lucimara ' +
    'lucineide luzia marlene maura mirian miriam nair nathalia neusa odete raimunda rosemeire rosimeire selma shirley ' +
    'silvana sirlene tatiane terezinha valdirene vania zilda zuleica'
  ).split(' ')
)
// Nome e sobrenome: palavras com maiúscula, com `da`, `de`, `do`, `dos`, `das` e `e` no meio.
const NAME_RE = /(?<![\p{L}\p{N}_@./\\-])(\p{Lu}\p{Ll}{1,20})(?:[ \t]+(?:(?:d[aeo]s?|e)[ \t]+)?\p{Lu}\p{Ll}{1,25}){1,3}(?![\p{L}\p{N}_])/gu
/** `Rua Maria Antonia`, `São Pedro`, `Escola Ana Neri`: nomes de lugares, não de pessoas. */
const PLACE_BEFORE =
  /(?<![a-z])(?:rua|av|avenida|travessa|alameda|praca|largo|estrada|rodovia|sao|santo|santa|dom|escola|colegio|hospital|edificio|ed|instituto|fundacao|universidade|faculdade|ponte|vila|jardim|parque|bairro|cidade|condominio|shopping|igreja|estadio|aeroporto|hotel|teatro|museu|centro)[\s.]+$/

function findNames(text, norm) {
  const out = []
  NAME_RE.lastIndex = 0
  let m
  while ((m = NAME_RE.exec(text)) !== null) {
    if (!FIRST_NAMES.has(norm.slice(m.index, m.index + m[1].length))) {
      // O nome pode começar na próxima palavra (`Hoje Maria Silva…`).
      NAME_RE.lastIndex = m.index + m[1].length
      continue
    }
    if (PLACE_BEFORE.test(norm.slice(Math.max(0, m.index - 16), m.index))) continue
    out.push({ start: m.index, end: m.index + m[0].length })
  }
  return out
}

// ---------- léxico dos dados sensíveis ----------

/** As quatro formas de uma palavra (`filiad` → filiado, filiada, filiados, filiadas). */
const forms = (stem) => [`${stem}o`, `${stem}a`, `${stem}os`, `${stem}as`]

/**
 * Para cada tipo: `strong` basta (com uma pessoa por perto, no modo "com contexto"); `weak` precisa também de uma palavra
 * de `context`. Tudo normalizado (sem acento, minúsculo); expressões com espaço casam palavra a palavra; `^` = só em
 * maiúsculas no texto (siglas). `predicates: false`: "o sistema tem biometria" fala de um recurso, não de uma pessoa, então
 * só identificador e substantivo de pessoa contam.
 */
const LEXICON = {
  health: {
    strong: [
      'hiv', 'aids', 'soropositivo', 'soropositiva', 'cancer', 'leucemia', 'quimioterapia', 'radioterapia', 'depressao',
      'esquizofrenia', 'esquizofrenico', 'esquizofrenica', 'bipolaridade', 'transtorno bipolar', 'autismo', 'autista',
      '^TDAH', 'diabetes', 'diabetico', 'diabetica', 'hipertensao', 'hipertenso', 'hipertensa', 'epilepsia',
      'epileptico', 'epileptica', 'alzheimer', 'parkinson', 'hepatite', 'tuberculose', 'hanseniase', 'sifilis',
      'gestante', 'gravida', 'gravidez', 'cadeirante', 'pessoa com deficiencia', 'deficiente visual',
      'deficiente auditivo', 'deficiente fisico', 'atestado medico', 'laudo medico', 'tipo sanguineo', 'hemodialise',
      'anorexia', 'bulimia', 'dependencia quimica', 'alcoolismo', 'alcoolatra', 'covid', 'internado', 'internada',
      'afastamento medico', 'licenca medica', 'burnout', 'sindrome de down', '^AVC', 'infarto', 'obesidade',
      'pregnant', 'diabetic', 'schizophrenia', 'medical condition', 'blood type'
    ],
    weak: [
      'doente', 'doenca', 'remedio', 'medicamento', 'medicacao', 'diagnostico', 'laudo', 'atestado', 'tratamento',
      'cirurgia', 'ansiedade', 'deficiencia', 'pcd', '^TEA', 'transplante', 'terapia', 'sintomas', 'depression',
      'diagnosis', 'illness'
    ],
    context: [
      'medico', 'medica', 'paciente', 'cid', 'saude', 'hospital', 'clinica', 'consulta', 'exame', 'exames', 'doutor',
      'doutora', 'dr', 'dra', 'crm', 'laudo', 'diagnostico', 'sintoma', 'sintomas', 'tratamento', 'internacao', 'ubs',
      'sus', 'enfermeiro', 'enfermeira', 'psiquiatra', 'psicologo', 'psicologa', 'cronico', 'cronica', 'deficiencia',
      'deficiente', 'afastado', 'afastada', 'afastamento', 'medical', 'doctor', 'patient', 'health'
    ],
    predicates: true
  },
  religion: {
    strong: [
      ...forms('catolic'), ...forms('evangelic'), 'protestante', 'espirita', 'umbandista', 'umbanda', 'candomble',
      'candomblecista', 'judeu', 'judia', ...forms('muculman'), ...forms('islamic'), 'budista', 'hindu', 'ateu', 'ateia',
      ...forms('agnostic'), 'testemunha de jeova', 'mormon', 'adventista', 'presbiteriano', 'presbiteriana',
      'pentecostal', 'cristao', 'crista', 'catholic', 'muslim', 'jewish', 'atheist', 'buddhist'
    ],
    weak: ['batista', 'religioso', 'religiosa', 'christian'],
    context: ['religiao', 'religioso', 'religiosa', 'igreja', 'fe', 'crenca', 'culto', 'religion', 'church', 'faith'],
    predicates: true
  },
  ethnicity: {
    strong: [
      ...forms('autodeclarad'), 'pardo', 'parda', 'pardos', 'pardas', 'indigena', 'indigenas', 'quilombola',
      'afrodescendente', 'afro brasileiro', 'afro brasileira', 'afrobrasileiro', 'afrobrasileira'
    ],
    weak: [...forms('pret'), ...forms('negr'), ...forms('branc'), ...forms('amarel'), 'black', 'white', 'asian', 'hispanic'],
    context: ['raca', 'cor', 'etnia', 'etnico', 'etnica', 'autodeclarada', 'autodeclarado', 'ibge', 'pele', 'race', 'ethnicity'],
    predicates: true
  },
  politics: {
    strong: [
      'filiado a partido', 'filiada a partido', 'filiacao partidaria', 'militante', 'eleitor de', 'eleitora de',
      'vota em', 'votou em', 'votaria em', 'bolsonarista', 'lulista', 'petista', 'comunista', 'anarquista',
      'antipetista', 'de esquerda', 'de direita'
    ],
    weak: ['^PT', '^PL', '^PSDB', '^PSOL', '^MDB', '^PDT', '^PSB', '^PP', '^PCDOB', '^PSD', '^PCO', '^PSTU', 'democrat', 'republican'],
    context: ['partido', 'filiado', 'filiada', 'filiacao', 'eleitor', 'eleitora', 'eleicao', 'eleicoes', 'voto', 'vota', 'votou', 'party'],
    predicates: true
  },
  union: {
    strong: [
      ...forms('sindicalizad'), 'filiado ao sindicato', 'filiada ao sindicato', 'contribuicao sindical', 'delegado sindical',
      'delegada sindical', 'dirigente sindical', 'mensalidade sindical', 'imposto sindical', 'filiacao sindical',
      'union member'
    ],
    weak: ['sindicato'],
    context: ['filiado', 'filiada', 'filiacao', 'associado', 'associada', 'contribui', 'mensalidade'],
    predicates: true
  },
  genetic: {
    strong: [
      'genoma', 'exame genetico', 'teste genetico', 'mutacao genetica', 'brca', 'brca1', 'brca2', 'teste de paternidade',
      'exame de paternidade', 'sequenciamento genetico', 'doenca genetica', 'predisposicao genetica', 'genetic test'
    ],
    weak: ['^DNA', 'dna'],
    context: ['exame', 'teste', 'genetico', 'genetica', 'paternidade', 'sequenciamento', 'laboratorio', 'amostra', 'resultado'],
    predicates: false
  },
  biometric: {
    strong: [
      'impressao digital', 'impressoes digitais', 'biometria', 'biometrico', 'biometrica', 'template biometrico',
      'reconhecimento facial', 'geometria da mao', 'assinatura biometrica', 'facial recognition', 'biometric'
    ],
    weak: ['iris', 'fingerprint', 'retina'],
    context: ['leitura', 'leitor', 'scan', 'biometria', 'biometric', 'escaneamento', 'cadastro'],
    predicates: false
  },
  sexual: {
    strong: [
      'orientacao sexual', 'homossexual', 'heterossexual', 'bissexual', 'gay', 'lesbica', 'transgenero', 'transexual',
      'travesti', 'vida sexual', 'assexual', 'pansexual', 'doenca sexualmente transmissivel', 'sexual orientation',
      'homosexual', 'lesbian', 'bisexual', 'transgender'
    ],
    weak: ['^IST', '^DST', '^LGBT', 'lgbtqia'],
    context: ['sexual', 'sexualmente', 'transmissivel', 'orientacao', 'tratamento', 'exame', 'diagnostico'],
    predicates: true
  },
  minor: {
    strong: [
      'menor de idade', 'menores de idade', 'crianca', 'criancas', 'adolescente', 'adolescentes', 'recem nascido',
      'recem nascida', 'menor aprendiz', 'underage', 'teenager'
    ],
    weak: ['bebe', 'child', 'children', 'kid'],
    context: ['idade', 'anos', 'meses', 'nasceu', 'escola', 'creche', 'pais', 'responsavel', 'years', 'school', 'parents'],
    predicates: true
  }
}

/** A primeira palavra de cada expressão → as expressões que começam com ela. */
const PHRASES = new Map()
const CONTEXT = {}
for (const [kind, lex] of Object.entries(LEXICON)) {
  CONTEXT[kind] = new Set(lex.context)
  for (const [list, weak] of [
    [lex.strong, false],
    [lex.weak, true]
  ]) {
    for (const entry of list) {
      const upper = entry.startsWith('^')
      const words = (upper ? entry.slice(1).toLowerCase() : entry).split(' ')
      const bucket = PHRASES.get(words[0]) ?? []
      bucket.push({ kind, words, weak, upper })
      PHRASES.set(words[0], bucket)
    }
  }
}

/** Substantivos de pessoa e parentesco: com eles por perto, o termo fala de alguém. */
const PERSON_NOUNS = new Set(
  (
    'paciente pacientes colaborador colaboradora colaboradores funcionario funcionaria funcionarios empregado empregada ' +
    'cliente clientes aluno aluna alunos alunas estudante candidato candidata titular dependente dependentes sr sra srta ' +
    'senhor senhora pessoa menino menina filho filha filhos filhas esposa esposo marido mae pai irmao irma avo tio tia ' +
    'primo prima neto neta sobrinho sobrinha namorado namorada beneficiario beneficiaria segurado segurada associado ' +
    'associada vizinho vizinha colega colegas cidadao cidada morador moradora requerente gestor gestora chefe ' +
    'patient employee applicant mr mrs ms son daughter wife husband mother father'
  ).split(' ')
)
/** Predicação: "é católico", "foi diagnosticada com", "tem HIV". Vale só logo antes do termo (até 3 palavras). */
const PREDICATES = new Set(
  (
    'eh sou somos era foi esta estava tem tinha tenho teve possui portador portadora diagnosticado diagnosticada ' +
    'sofre convive declarou declara declarado declarada virou nasceu is am was has diagnosed'
  ).split(' ')
)
const WINDOW = 12
const PREDICATE_WINDOW = 3

/** 1 = pessoa (identificador ou substantivo), 2 = predicação. Uma posição por palavra. */
function buildAnchors(text, toks, ids) {
  const anchors = new Uint8Array(toks.length)
  for (let i = 0; i < toks.length; i++) {
    const w = toks[i].word
    if (PERSON_NOUNS.has(w)) anchors[i] = 1
    // `é` vira `e` ao normalizar, igual à conjunção: só a do texto original conta.
    else if (PREDICATES.has(w) || (w === 'e' && text[toks[i].start] !== 'e' && text[toks[i].start] !== 'E')) anchors[i] = 2
  }
  for (const id of ids) {
    for (let i = tokenAt(toks, id.start); i < toks.length && toks[i].start < id.end; i++) anchors[i] = 1
  }
  return anchors
}

/**
 * Há uma pessoa perto das palavras `from`..`to`? Identificador ou substantivo até `window` palavras antes ou depois;
 * predicação até 3 palavras antes. As próprias palavras do termo não contam.
 */
function nearPerson(anchors, from, to, predicates = true, window = WINDOW) {
  for (let i = Math.max(0, from - window); i <= Math.min(anchors.length - 1, to + window); i++) {
    if (i >= from && i <= to) continue
    if (anchors[i] === 1) return true
    if (predicates && anchors[i] === 2 && i < from && from - i <= PREDICATE_WINDOW) return true
  }
  return false
}

function hasContext(toks, kind, from, to) {
  const words = CONTEXT[kind]
  for (let i = Math.max(0, from - WINDOW); i <= Math.min(toks.length - 1, to + WINDOW); i++) {
    if ((i < from || i > to) && words.has(toks[i].word)) return true
  }
  return false
}

// ---------- chave e valor (JSON, YAML, formulário, CSV) ----------

/** Nomes de campo (sem `_`, espaço e hífen) que, com um valor preenchido, contam sozinhos. */
const KEY_KINDS = new Map()
for (const [kind, keys] of Object.entries({
  health: 'cid cid10 diagnostico diagnosticos doenca doencas tiposanguineo alergia alergias deficiencia laudo medicamento medicamentos comorbidade comorbidades condicaosaude condicaodesaude diagnosis bloodtype medicalcondition',
  religion: 'religiao religion credo',
  ethnicity: 'raca corraca racacor etnia race ethnicity corpele cordapele',
  politics: 'partido partidopolitico filiacaopartidaria politicalparty',
  union: 'sindicato sindicalizado filiacaosindical unionmember',
  genetic: 'dna genoma dadosgeneticos genetic',
  biometric: 'biometria impressaodigital templatebiometrico biometric facialtemplate',
  sexual: 'orientacaosexual sexualorientation vidasexual',
  income: 'salario salary renda rendamensal remuneracao income valorpago datapagamento historicocompras historicopagamentos prolabore rendimentos',
  birth: 'datanascimento datadenascimento dtnasc dtnascimento nascimento dob birthdate dateofbirth naturalidade',
  rg: 'rg numerorg',
  address: 'endereco logradouro enderecoresidencial homeaddress',
  name: 'nome nomecompleto fullname nomemae nomedamae nomepai nomedopai'
})) {
  for (const k of keys.split(' ')) KEY_KINDS.set(k, kind)
}
/** Valores que descrevem o campo, não uma pessoa: esquema, tipo, obrigatoriedade. */
const NOT_VALUES = new Set(
  (
    'string str varchar nvarchar char text int integer bigint number numeric decimal float double bool boolean enum ' +
    'null undefined none nil date datetime timestamp any object array list dict obrigatorio obrigatoria opcional ' +
    'required optional nullable unique default pk fk index tipo type nenhum nenhuma n/a na vazio empty'
  ).split(' ')
)
const compactKey = (k) => k.replace(/[_\s-]/g, '')
/** Os finais possíveis de cada nome de campo (`sanguineo` de `tiposanguineo`), para descartar rápido o `:` comum. */
const KEY_SUFFIXES = new Set(
  [...KEY_KINDS.keys()].flatMap((k) => [...k].map((_, i) => k.slice(i))).filter((s) => s.length >= 2)
)

const isWordCode = (c) => (c >= 97 && c <= 122) || (c >= 48 && c <= 57) || c === 95 // a-z 0-9 _
const isBlank = (c) => c === 32 || c === 9 || c === 13 || c === 10
const VALUE_START_STOP = new Set([...' \t\r\n,;{}[]()<>|?=:"\'`$@!&*#/\\+'])
// Termina na quebra de linha, `;`, chaves e colchetes, e na vírgula que não está entre dígitos (`R$ 5.000,00`).
const UNQUOTED_RE = /(?:[^\n;{}[\],]|(?<=\d),(?=\d)){1,80}/y

/**
 * Palavras que fazem do valor um rótulo do campo, não um dado: `religion: 'Religião'`, `genetic: 'Dado genético'`
 * (dicionários de tradução, enums, tabelas de tipos). As palavras de contexto da categoria e o próprio nome do campo.
 */
const LABEL_WORDS = {}
for (const [key, kind] of KEY_KINDS) {
  LABEL_WORDS[kind] ??= new Set([...(CONTEXT[kind] ?? []), 'dado', 'dados', 'data'])
  LABEL_WORDS[kind].add(key)
}
for (const [kind, words] of Object.entries({
  income: 'renda salario pagamento pagamentos payments income salary',
  ethnicity: 'racial etnica ethnic origem origin',
  politics: 'politica political opiniao opinion',
  union: 'sindical union membership',
  sexual: 'sex',
  health: 'saude',
  birth: 'nascimento birth date data',
  address: 'endereco street address rua',
  name: 'nome name',
  rg: 'rg identidade'
})) {
  for (const w of words.split(' ')) LABEL_WORDS[kind].add(w)
}

/** O valor (já normalizado) é um rótulo ou uma frase sobre o campo, não um dado de alguém? */
function isLabel(value, key, kind) {
  const words = value.match(/[a-z0-9]+/g) ?? []
  if (words.length === 0 || words.length >= 5 || /[.!?]$/.test(value)) return true
  if (words.some((w) => LABEL_WORDS[kind].has(w))) return true
  // `rg: 'RG (ID card)'`, `religion: 'Religião'`: o valor começa como o nome do campo.
  const prefix = key.slice(0, Math.min(4, key.length))
  return words[0].startsWith(prefix)
}

/** O valor depois de `:` ou `=`, se for um valor de verdade (texto entre aspas ou palavra que não é um tipo). */
function valueAt(text, norm, pos, key, kind) {
  let i = pos
  while (i < text.length && i - pos < 3 && (text[i] === ' ' || text[i] === '\t')) i++
  const q = text[i]
  const quoted = q === '"' || q === "'"
  let start
  let end
  if (quoted) {
    end = text.indexOf(q, i + 1)
    if (end < 0 || end - i > 200 || text.slice(i + 1, end).includes('\n')) return null
    start = i + 1
  } else {
    if (i >= text.length || VALUE_START_STOP.has(text[i])) return null
    UNQUOTED_RE.lastIndex = i
    const m = UNQUOTED_RE.exec(text)
    if (!m) return null
    start = i
    end = i + m[0].length
  }
  while (end > start && isBlank(text.charCodeAt(end - 1))) end--
  while (start < end && isBlank(text.charCodeAt(start))) start++
  if (end <= start) return null
  const value = norm.slice(start, end)
  if (!/[a-z0-9]/.test(value)) return null
  const first = value.split(/[\s|]/)[0]
  if (quoted) {
    if (NOT_VALUES.has(value)) return null
  } else {
    if (NOT_VALUES.has(first) || compactKey(first) === key) return null
    // `pessoa.religiao`, `get(x)`: uma referência no código, não um valor.
    if (/^[a-z_$][\w$]*[.(]/.test(value)) return null
  }
  return isLabel(value, key, kind) ? null : { start, end }
}

/**
 * Campo sensível com valor preenchido: `"religiao": "x"`, `religiao=x`, `Religião: católica`. Sem valor (`religiao:
 * string`, `religiao VARCHAR(20)`) ou com um rótulo no lugar do valor (`religion: 'Religião'`) não conta. Devolve
 * `{ kind, start, end }`, com o trecho do valor.
 */
function keyValueHits(text, norm = normalize(text)) {
  const out = []
  for (let at = norm.indexOf(':'), eq = norm.indexOf('='); at >= 0 || eq >= 0; ) {
    // As duas buscas andam juntas: a próxima posição é a menor das duas.
    let pos
    if (eq < 0 || (at >= 0 && at < eq)) {
      pos = at
      at = norm.indexOf(':', at + 1)
    } else {
      pos = eq
      eq = norm.indexOf('=', eq + 1)
    }
    // `==`, `:=` de comparação e `::` não são atribuição de um valor.
    const next = norm[pos + 1]
    const prev = norm[pos - 1]
    if (next === '=' || next === ':' || prev === '=' || prev === '!' || prev === '<' || prev === '>' || prev === ':') continue
    let j = pos
    while (j > 0 && pos - j < 3 && (norm[j - 1] === ' ' || norm[j - 1] === '"' || norm[j - 1] === "'")) j--
    let k = j
    while (k > 0 && j - k < 40 && isWordCode(norm.charCodeAt(k - 1))) k--
    // A última palavra antes do `:` precisa ser o fim de algum nome de campo: o resto do texto nem é olhado.
    if (k === j || !KEY_SUFFIXES.has(compactKey(norm.slice(k, j)))) continue
    // Até três palavras (`data de nascimento`, `tipo sanguineo`), separadas por espaço ou hífen.
    const parts = [norm.slice(k, j)]
    for (let w = k; parts.length < 3 && w > 1 && (norm[w - 1] === ' ' || norm[w - 1] === '-'); ) {
      let b = w - 1
      while (b > 0 && w - 1 - b < 40 && isWordCode(norm.charCodeAt(b - 1))) b--
      if (b === w - 1) break
      parts.unshift(norm.slice(b, w - 1))
      w = b
    }
    let key = null
    for (let n = 1; n <= parts.length && key === null; n++) {
      const c = compactKey(parts.slice(-n).join(''))
      if (KEY_KINDS.has(c)) key = c
    }
    if (key === null) continue
    const kind = KEY_KINDS.get(key)
    const v = valueAt(text, norm, pos + 1, key, kind)
    if (v) out.push({ kind, ...v })
  }
  return out
}

/** Tabela (CSV, TSV, `;`) com coluna sensível no cabeçalho **e** com linhas de dados: cada célula preenchida conta. */
function tableHits(text, norm) {
  const out = []
  const TAB = 9
  const SEMI = 59
  const COMMA = 44
  const lineEnd = (from) => {
    const e = norm.indexOf('\n', from)
    return e < 0 ? norm.length : e
  }
  /** O separador da linha: tabulação, `;` ou `,`, nessa ordem de preferência. Só olha a própria linha. */
  const sepOf = (from, to) => {
    let found = 0
    for (let i = from; i < to; i++) {
      const c = norm.charCodeAt(i)
      if (c === TAB) return TAB
      if (c === SEMI) found = SEMI
      else if (c === COMMA && found === 0) found = COMMA
    }
    return found
  }
  const trimmed = (c) => c === 32 || c === TAB || c === 13 || c === 34 || c === 39 // espaço, \t, \r, " e '
  /** As células da linha `[início, fim)`, sem espaços e aspas nas pontas. */
  const cells = (from, to, sep) => {
    const list = []
    let cell = from
    for (let i = from; i <= to && list.length <= 200; i++) {
      if (i < to && norm.charCodeAt(i) !== sep) continue
      let a = cell
      let b = i
      while (a < b && trimmed(norm.charCodeAt(a))) a++
      while (b > a && trimmed(norm.charCodeAt(b - 1))) b--
      list.push([a, b])
      cell = i + 1
    }
    return list
  }
  const nameOf = (a, b) => {
    const name = norm.slice(a, b)
    return /[_\s-]/.test(name) ? compactKey(name) : name
  }
  let s = 0
  while (s < norm.length) {
    const e = lineEnd(s)
    const sep = e - s <= 4000 && e + 1 < norm.length ? sepOf(s, e) : 0
    if (sep === 0) {
      s = e + 1
      continue
    }
    const header = cells(s, e, sep)
    const cols = []
    let named = 0
    for (let idx = 0; idx < header.length; idx++) {
      const [a, b] = header[idx]
      const code = norm.charCodeAt(a)
      if (b - a < 2 || code < 97 || code > 122) continue
      named++
      const key = nameOf(a, b)
      const kind = KEY_KINDS.get(key)
      if (kind) cols.push([idx, kind, key])
    }
    // Um cabeçalho tem pelo menos duas colunas com nome (uma lista `'rg',` em código tem uma só) e uma delas é sensível.
    if (named < 2 || cols.length === 0) {
      s = e + 1
      continue
    }
    let rs = e + 1
    for (let rows = 0; rs < norm.length && rows < 10_000; rows++) {
      const re = lineEnd(rs)
      if (re - rs > 4000) break
      const data = cells(rs, re, sep)
      if (data.length !== header.length) break
      for (const [idx, kind, key] of cols) {
        const [a, b] = data[idx]
        const v = norm.slice(a, b)
        if (b > a && /[a-z0-9]/.test(v) && !NOT_VALUES.has(v) && !isLabel(v, key, kind)) out.push({ kind, start: a, end: b })
      }
      rs = re + 1
    }
    s = rs
  }
  return out
}

// ---------- tipos que dependem de contexto ----------

/** `CID F32.1`, `CID-10: J45`: o código da doença conta sozinho. */
const CID_RE = /(?<![a-z0-9])cid[\s:._-]{0,3}(?:10[\s:._-]{0,3})?([a-z]\d{2}(?:\.\d{1,2})?)(?![a-z0-9])/dg
/** Um valor em reais. */
const MONEY_RE = /r\$\s?\d[\d.,]{0,15}|\d[\d.,]{0,15}\s?(?:mil\s+)?reais/g
const INCOME_WORDS = new Set(['salario', 'salarios', 'renda', 'remuneracao', 'prolabore', 'ordenado', 'vencimentos', 'rendimentos', 'salary', 'income'])
/** "há 5 anos", "por 2 anos": tempo, não idade. */
const NOT_AGE_BEFORE = new Set(['ha', 'faz', 'por', 'durante', 'apos', 'em', 'nos', 'ultimos', 'proximos', 'cada', 'mais', 'menos', 'ate', 'ago', 'for', 'in'])
const AGE_UNITS = new Set(['anos', 'ano', 'meses', 'mes', 'years', 'year', 'months'])

/** Tudo o que se acha num texto, calculado uma vez e só quando um tipo pede. */
class Scan {
  constructor(text, mode, now) {
    this.text = text
    this.mode = mode
    this.now = now
    this.norm = normalize(text)
    this.cache = new Map()
  }

  get toks() {
    this._toks ??= tokens(this.text, this.norm)
    return this._toks
  }

  get kv() {
    this._kv ??= [...keyValueHits(this.text, this.norm), ...tableHits(this.text, this.norm)]
    return this._kv
  }

  get anchors() {
    if (!this._anchors) {
      const ids = ['cpf', 'rg', 'email', 'phone', 'name', 'birth'].flatMap((k) => this.formatted(k))
      this._anchors = buildAnchors(this.text, this.toks, ids)
    }
    return this._anchors
  }

  /** Os trechos de um tipo com formato (sem os de chave e valor). */
  formatted(kind) {
    const key = `f:${kind}`
    if (!this.cache.has(key)) this.cache.set(key, FORMATTED[kind] ? FORMATTED[kind](this) : [])
    return this.cache.get(key)
  }

  /** Os termos do léxico, de todos os tipos, já com a regra do modo. */
  get lexical() {
    if (this._lexical) return this._lexical
    const out = []
    const toks = this.toks
    for (let i = 0; i < toks.length; i++) {
      const list = PHRASES.get(toks[i].word)
      if (!list) continue
      for (const p of list) {
        const last = i + p.words.length - 1
        if (last >= toks.length) continue
        let ok = true
        for (let k = 1; k < p.words.length && ok; k++) ok = toks[i + k].word === p.words[k]
        if (!ok) continue
        if (p.upper) {
          const orig = this.text.slice(toks[i].start, toks[i].end)
          if (orig !== orig.toUpperCase()) continue
        }
        if (p.weak && !hasContext(toks, p.kind, i, last)) continue
        if (this.mode === 'context' && !nearPerson(this.anchors, i, last, LEXICON[p.kind].predicates)) continue
        out.push({ kind: p.kind, start: toks[i].start, end: toks[last].end })
      }
    }
    this._lexical = out
    return out
  }

  /** Idade abaixo de 18 perto de uma pessoa (`meu filho de 7 anos`); tempo (`há 5 anos`, `5 anos de casa`) não conta. */
  get ages() {
    const out = []
    const toks = this.toks
    for (let i = 0; i < toks.length - 1; i++) {
      const w = toks[i].word
      if (!/^\d{1,2}$/.test(w) || !AGE_UNITS.has(toks[i + 1].word)) continue
      const n = Number(w)
      const months = /^(meses|mes|months)$/.test(toks[i + 1].word)
      if (n === 0 || (!months && n >= 18)) continue
      if (i > 0 && NOT_AGE_BEFORE.has(toks[i - 1].word)) continue
      const after = toks[i + 2]?.word
      if ((after === 'de' || after === 'of') && !['idade', 'age'].includes(toks[i + 3]?.word)) continue
      if (!nearPerson(this.anchors, i, i + 1, false, 6)) continue
      out.push({ kind: 'minor', start: toks[i].start, end: toks[i + 1].end })
    }
    return out
  }

  /** Renda: a palavra e um valor em reais perto dela (com uma pessoa por perto, no modo "com contexto"). */
  get income() {
    const out = []
    const toks = this.toks
    for (let i = 0; i < toks.length; i++) {
      const w = toks[i].word === 'pro' && toks[i + 1]?.word === 'labore' ? 'prolabore' : toks[i].word
      if (!INCOME_WORDS.has(w)) continue
      if (this.mode === 'context' && !nearPerson(this.anchors, i, i, false)) continue
      const from = Math.max(0, toks[i].start - 60)
      const window = this.norm.slice(from, toks[i].end + 80)
      for (const m of window.matchAll(MONEY_RE)) out.push({ kind: 'income', start: from + m.index, end: from + m.index + m[0].length })
    }
    return out
  }

  hits(kind) {
    if (this.cache.has(kind)) return this.cache.get(kind)
    let list = [...this.formatted(kind), ...this.kv.filter((h) => h.kind === kind)]
    if (LEXICON[kind]) list.push(...this.lexical.filter((h) => h.kind === kind))
    if (kind === 'health') list.push(...scan(CID_RE, this.norm, () => true, 1))
    if (kind === 'minor') {
      this.formatted('birth')
      list.push(...this.ages, ...this.cache.get('minorBirth'))
    }
    if (kind === 'income') list.push(...this.income)
    // Na ordem do texto e sem repetição (o mesmo trecho achado por duas regras fica lado a lado depois de ordenar).
    list.sort((a, b) => a.start - b.start || b.end - a.end)
    const unique = []
    for (const h of list) {
      const last = unique[unique.length - 1]
      if (!last || last.start !== h.start || last.end !== h.end) unique.push({ start: h.start, end: h.end })
    }
    list = unique
    this.cache.set(kind, list)
    return list
  }
}

/** Cada tipo com formato: a regra que acha candidatos e a conferência que separa o dado de verdade do número parecido. */
const FORMATTED = {
  cpf: (s) => scan(CPF_RE, s.text, (m) => cpfOk(digits(m[0]))),
  cnpj: (s) =>
    scan(CNPJ_RE, s.text, (m) => {
      const c = m[0].replace(/[./-]/g, '')
      // Com letras, só formatado: 14 maiúsculas e dígitos soltos são um identificador qualquer muitas vezes.
      return (/^\d+$/.test(c) || m[0] !== c) && cnpjOk(c)
    }),
  rg: (s) => scan(RG_RE, s.norm, (m) => rgOk(m[1]), 1),
  card: (s) => scan(CARD_RE, s.text, (m) => cardOk(digits(m[0]))),
  email: (s) => scan(EMAIL_RE, s.text, (m) => !EXAMPLE_DOMAIN.test(m[1])),
  phone: (s) => scan(PHONE_RE, s.text),
  name: (s) => findNames(s.text, s.norm),
  birth: (s) => {
    const dates = []
    const minors = []
    for (const m of s.norm.matchAll(BIRTH_RE)) {
      const age = ageFrom(m, s.now)
      if (age === null) continue
      const [start, end] = m.indices[1]
      dates.push({ start, end })
      if (age < 18) minors.push({ start, end })
    }
    s.cache.set('minorBirth', minors)
    return [...dates, ...scan(BIRTHPLACE_RE, s.text, () => true, 1)]
  },
  address: (s) => [
    ...scan(ADDRESS_RE, s.text),
    ...scan(CEP_RE, s.norm, (m) =>
      PLACE_WORDS_RE.test(s.norm.slice(Math.max(0, m.index - 60), m.index + m[0].length + 60))
    ),
    ...scan(CEP_LABELED_RE, s.norm, () => true, 1)
  ],
  ip: (s) => [
    ...scan(IPV4_RE, s.text, (m) => {
      if (VERSION_BEFORE.test(s.norm.slice(Math.max(0, m.index - 12), m.index))) return false
      return publicV4(m[0].split('.').map(Number))
    }),
    ...scan(IPV6_RE, s.text, (m) => publicV6(m[0]))
  ],
  location: (s) =>
    scan(LOCATION_RE, s.text, (m) => Math.abs(Number(m[1])) <= 90 && Math.abs(Number(m[2])) <= 180),
  cookie: (s) => [
    ...scan(COOKIE_HEADER_RE, s.text, (m) => /[\w.-]+=[^;\s]{4,}/.test(m[1]), 1),
    ...scan(COOKIE_NAME_RE, s.text, () => true, 1)
  ],
  secret: (s) => scan(SECRET_RE, s.text, (m) => !EXAMPLE_SECRET.test(m[0]))
}

/** `[CPF-1]`, `[HEALTH-2]`: os marcadores da versão mascarada. O filtro não os conta (nem como termo, nem como pessoa). */
const MARKER_RE = /\[[A-Z]{2,9}-\d{1,4}\]/g

/**
 * Os trechos achados em `text` (só dos tipos de `kinds`), na ordem de `KINDS` e, dentro de cada tipo, do texto. `start`
 * e `end` são posições em `text`: servem para mascarar o trecho sem devolver o valor a ninguém. `mode`: `context` (o termo
 * sensível precisa de uma pessoa por perto) ou `strict` (o termo basta). `now` decide quem é menor de idade.
 */
function find(text, kinds, { mode = 'context', now = Date.now() } = {}) {
  const clean = text.replace(MARKER_RE, (m) => ' '.repeat(m.length))
  const s = new Scan(clean, mode === 'strict' ? 'strict' : 'context', now)
  const out = []
  for (const kind of KINDS) {
    if (!kinds.includes(kind)) continue
    for (const h of s.hits(kind)) out.push({ kind, start: h.start, end: h.end })
  }
  return out
}

/** Os tipos de dado (de `kinds`) achados em `text`, na ordem de `KINDS`. */
function detect(text, kinds, options) {
  const found = new Set(find(text, kinds, options).map((s) => s.kind))
  return KINDS.filter((k) => found.has(k))
}

// ---------- as duas saídas: mascarar e "eu revisei" ----------

/** O valor de um trecho, sem formatação: `123.456.789-09` e `12345678909` são o mesmo CPF. */
const valueOf = (text, h) => normalize(text.slice(h.start, h.end)).replace(/[^a-z0-9]/g, '')

/** Trechos sobrepostos viram um só, o maior (um telefone dentro de um endereço some com o endereço). */
function outermost(hits) {
  const sorted = [...hits].sort((a, b) => a.start - b.start || b.end - a.end)
  const kept = []
  for (const h of sorted) {
    const last = kept[kept.length - 1]
    if (!last || h.start >= last.end) kept.push(h)
    else if (h.end - h.start > last.end - last.start) kept[kept.length - 1] = h
  }
  return kept
}

/**
 * Troca cada trecho por um marcador neutro e numerado (`[CPF-1]`, `[HEALTH-1]`). O mesmo valor ganha o mesmo número no
 * texto inteiro, para o Claude ainda entender quem é quem. `numbers` guarda a numeração entre passadas.
 */
function redact(text, hits, numbers = new Map()) {
  let out = ''
  let at = 0
  for (const h of outermost(hits)) {
    const tag = h.kind.toUpperCase()
    const id = `${tag}:${valueOf(text, h)}`
    if (!numbers.has(id)) {
      const n = (numbers.get(`#${tag}`) ?? 0) + 1
      numbers.set(`#${tag}`, n)
      numbers.set(id, n)
    }
    out += `${text.slice(at, h.start)}[${tag}-${numbers.get(id)}]`
    at = h.end
  }
  return out + text.slice(at)
}

/**
 * A versão mascarada inteira: mascara até não sobrar nada. Tirar um trecho encurta a distância entre as palavras, e um
 * termo fraco pode passar a ter contexto: por isso mais de uma passada.
 */
function redactAll(text, kinds, options) {
  const numbers = new Map()
  let out = text
  for (let pass = 0; pass < 5; pass++) {
    const hits = find(out, kinds, options)
    if (hits.length === 0) break
    out = redact(out, hits, numbers)
  }
  return out
}

const BASE32 = '0123456789ABCDEFGHJKMNPQRSTVWXYZ'

/**
 * O código do "eu revisei": 4 caracteres do HMAC-SHA256 dos trechos achados (tipo e valor sem formatação, únicos e em
 * ordem), com o sal local. Vale só para esses dados: outro valor, ou um achado a mais, dá outro código. O sal impede que o
 * código, que aparece na tela, ajude a adivinhar um CPF.
 */
function reviewCode(text, hits, salt) {
  const items = [...new Set(hits.map((h) => `${h.kind}:${valueOf(text, h)}`))].sort()
  const digest = crypto.createHmac('sha256', salt).update(items.join('\n')).digest()
  const bits = (digest[0] << 12) | (digest[1] << 4) | (digest[2] >> 4)
  let code = ''
  for (let i = 3; i >= 0; i--) code += BASE32[(bits >> (i * 5)) & 31]
  return code
}

const REVIEW_RE = /^\s*#(?:revisado|reviewed)-([0-9a-z]{4})(?![0-9a-z])/i

/** O código no começo do prompt (`#revisado-XXXX` ou `#reviewed-XXXX`), em maiúsculas, e onde ele termina. */
function readReview(text) {
  const m = REVIEW_RE.exec(text)
  return m ? { code: m[1].toUpperCase(), end: m[0].length } : null
}

// ---------- área de transferência ----------

// Sem `Add-Type` (chamaria o compilador a cada vez). O texto chega pela entrada padrão em Base64 (UTF-8 por baixo): os
// acentos chegam certos qualquer que seja a página de código do console. Os três formatos extras tiram a cópia do
// histórico (Win+V) e da sincronização na nuvem.
const CLIPBOARD_PS = [
  "$ErrorActionPreference='Stop'",
  "[void][Reflection.Assembly]::LoadWithPartialName('System.Windows.Forms')",
  '$t=[Text.Encoding]::UTF8.GetString([Convert]::FromBase64String([Console]::In.ReadToEnd().Trim()))',
  '$d=New-Object Windows.Forms.DataObject',
  '$d.SetData([Windows.Forms.DataFormats]::UnicodeText,$t)',
  "foreach($f in 'ExcludeClipboardContentFromMonitorProcessing','CanIncludeInClipboardHistory','CanUploadToCloudClipboard'){$d.SetData($f,[IO.MemoryStream]::new([BitConverter]::GetBytes([int]0)))}",
  '[Windows.Forms.Clipboard]::SetDataObject($d,$true,10,100)'
].join(';')

/** Copia a versão mascarada para a área de transferência. `done(true)` se copiou; desiste em 5 s. Só no Windows. */
function copyRedacted(text, done, spawn = childProcess.spawn) {
  if (process.platform !== 'win32' || typeof spawn !== 'function') return done(false)
  let settled = false
  const finish = (ok) => {
    if (settled) return
    settled = true
    clearTimeout(timer)
    done(ok)
  }
  let child
  try {
    child = spawn(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-STA', '-EncodedCommand', Buffer.from(CLIPBOARD_PS, 'utf16le').toString('base64')],
      { windowsHide: true, stdio: ['pipe', 'ignore', 'ignore'] }
    )
  } catch {
    return done(false)
  }
  const timer = setTimeout(() => {
    child.kill()
    finish(false)
  }, COPY_TIMEOUT_MS)
  child.on('error', () => finish(false))
  child.on('exit', (code) => finish(code === 0))
  child.stdin.on('error', () => finish(false))
  child.stdin.end(Buffer.from(text, 'utf8').toString('base64'))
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
    rg: 'RG',
    card: 'número de cartão',
    email: 'e-mail',
    phone: 'telefone',
    name: 'nome de pessoa',
    birth: 'data ou local de nascimento',
    address: 'endereço',
    ip: 'endereço IP',
    location: 'localização',
    cookie: 'cookie de sessão',
    income: 'renda ou pagamentos',
    secret: 'chave de API, token ou chave privada',
    health: 'saúde',
    religion: 'religião',
    ethnicity: 'origem racial ou étnica',
    politics: 'opinião política',
    union: 'filiação sindical',
    genetic: 'dado genético',
    biometric: 'biometria',
    sexual: 'vida sexual',
    minor: 'dado de criança ou adolescente'
  },
  en: {
    cpf: 'a CPF number',
    cnpj: 'a CNPJ number',
    rg: 'an RG (ID card) number',
    card: 'a card number',
    email: 'an email address',
    phone: 'a phone number',
    name: "a person's name",
    birth: 'a date or place of birth',
    address: 'a home address',
    ip: 'an IP address',
    location: 'a location',
    cookie: 'a session cookie',
    income: 'income or payment data',
    secret: 'an API key, token or private key',
    health: 'health',
    religion: 'religion',
    ethnicity: 'racial or ethnic origin',
    politics: 'political opinion',
    union: 'union membership',
    genetic: 'genetic data',
    biometric: 'biometrics',
    sexual: 'sex life',
    minor: 'data about a child or teenager'
  }
}
const SENSITIVE_LABEL = { pt: 'dado sensível', en: 'sensitive data' }
const AND = { pt: 'e', en: 'and' }
const HOW_TO_OFF = {
  pt: 'Para desligar o filtro: Configurações do Claude Buddy → Segurança → Filtro de dados pessoais.',
  en: 'To turn the filter off: Claude Buddy settings → Security → Personal data filter.'
}

const list = (items, lang) =>
  items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} ${AND[lang]} ${items[items.length - 1]}`

/** "CPF e dado sensível (saúde, religião)": os sensíveis vão juntos, entre parênteses. Nunca o valor nem o termo. */
function describe(found, lang) {
  const sensitive = found.filter((k) => SENSITIVE_KINDS.includes(k)).map((k) => NAMES[lang][k])
  const items = []
  for (const k of found) {
    if (SENSITIVE_KINDS.includes(k)) {
      if (k === found.find((x) => SENSITIVE_KINDS.includes(x))) items.push(`${SENSITIVE_LABEL[lang]} (${sensitive.join(', ')})`)
    } else items.push(NAMES[lang][k])
  }
  return list(items, lang)
}

/**
 * O que o usuário lê quando o prompt é barrado: o tipo do dado (nunca o valor), as duas saídas e a versão mascarada.
 * `redacted` ausente: só o motivo (o formato da 0.7). `copied`: a versão já está na área de transferência.
 */
function blockMessage(found, lang, { redacted, code, copied = false } = {}) {
  const pt = lang === 'pt'
  let msg = pt
    ? `Claude Buddy: prompt bloqueado. Ele parece ter ${describe(found, lang)}. Nada foi enviado ao Claude.\n`
    : `Claude Buddy: prompt blocked. It seems to contain ${describe(found, lang)}. Nothing was sent to Claude.\n`
  if (redacted === undefined) {
    msg += pt ? 'Tire o dado e envie de novo.\n' : 'Remove it and send again.\n'
    return `${msg}${HOW_TO_OFF[lang]}\n`
  }
  msg += copied
    ? pt
      ? '• Enviar sem esses dados: a versão mascarada já está na área de transferência. Cole (Ctrl+V) e envie.\n'
      : '• Send it without that data: the masked version is already on your clipboard. Paste it (Ctrl+V) and send.\n'
    : pt
      ? '• Enviar sem esses dados: copie a versão mascarada abaixo e envie.\n'
      : '• Send it without that data: copy the masked version below and send it.\n'
  if (code) {
    msg += pt
      ? `• Revisou e não são dados pessoais? Envie de novo começando com #revisado-${code}\n`
      : `• Checked it and it is not personal data? Send it again starting with #reviewed-${code}\n`
  } else if (found.some((k) => UNREVIEWABLE.includes(k))) {
    msg += pt
      ? '• Chave de API, token e chave privada nunca vão ao Claude: para eles, só a versão mascarada.\n'
      : '• API keys, tokens and private keys never go to Claude: for them, only the masked version.\n'
  }
  const cut = redacted.length > SHOWN_MAX
  const shown = cut ? `${redacted.slice(0, SHOWN_MAX)}…` : redacted
  msg += pt ? '--- versão mascarada ---\n' : '--- masked version ---\n'
  msg += `${shown}\n`
  if (cut) {
    msg += copied
      ? pt
        ? '(continua na área de transferência)\n'
        : '(the rest is on your clipboard)\n'
      : pt
        ? '(cortada: o texto é longo demais para mostrar inteiro)\n'
        : '(cut: the text is too long to show in full)\n'
  }
  msg += '---\n'
  return `${msg}${HOW_TO_OFF[lang]}\n`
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

const DEFAULT_CONFIG = { kinds: DEFAULT_KINDS, lang: 'pt', files: true, mode: 'context', copy: true, review: true, salt: null }

/**
 * O que o widget gravou: os tipos ligados, o idioma, os arquivos sensíveis, o modo, a cópia para a área de transferência,
 * o "eu revisei" e o sal do código. Ausente ou inválido: o padrão, sem o "eu revisei" (não há sal).
 */
function readConfig(file) {
  try {
    const c = JSON.parse(fs.readFileSync(file, 'utf8'))
    const kinds = Array.isArray(c.kinds) ? KINDS.filter((k) => c.kinds.includes(k)) : DEFAULT_KINDS
    return {
      kinds,
      lang: c.lang === 'en' ? 'en' : 'pt',
      files: c.files !== false,
      mode: MODES.includes(c.mode) ? c.mode : 'context',
      copy: c.copy !== false,
      review: c.review !== false,
      salt: typeof c.salt === 'string' && /^[0-9a-f]{32}$/.test(c.salt) ? c.salt : null
    }
  } catch {
    return { ...DEFAULT_CONFIG }
  }
}

// ---------- registro ----------

/** Ao lado do hook: uma linha por bloqueio (ou liberação), com a hora e os tipos. Nunca o texto nem o valor. */
const LOG_NAME = 'buddy-guard-log.jsonl'

/** Anota um bloqueio (ou, com `action: 'reviewed'`, uma liberação) para o contador da tela. Falhar aqui não muda nada. */
function recordBlock(file, found, at = Date.now(), action) {
  try {
    fs.appendFileSync(file, `${JSON.stringify(action ? { at, kinds: found, action } : { at, kinds: found })}\n`)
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
 * O que fazer com um evento do Claude Code:
 * - `null`: deixa passar.
 * - `{ reviewed: true, kinds }`: deixa passar pelo código de revisão (vai para o registro como liberação).
 * - `{ message, kinds }`: barra com esta mensagem (arquivo sensível, falha).
 * - `{ kinds, redacted, code }`: barra o prompt; a mensagem sai de `blockMessage` depois de tentar copiar.
 */
function decide(event, config, now = Date.now()) {
  if (event?.hook_event_name === 'PreToolUse') {
    if (!config.files) return null
    const file = toolPaths(event.tool_input).find(isSecretFile)
    return file ? { message: fileMessage(file, config.lang), kinds: ['file'] } : null
  }
  if (typeof event?.prompt !== 'string') return { message: failMessage(config.lang), kinds: null }
  const review = readReview(event.prompt)
  // O código não é dado de ninguém: sai do texto conferido (mantendo as posições).
  const body = review ? ' '.repeat(review.end) + event.prompt.slice(review.end) : event.prompt
  const options = { mode: config.mode, now }
  const hits = find(body, config.kinds, options)
  if (hits.length === 0) return null
  const kinds = KINDS.filter((k) => hits.some((h) => h.kind === k))
  const reviewable = config.review && config.salt && !kinds.some((k) => UNREVIEWABLE.includes(k))
  const code = reviewable ? reviewCode(body, hits, config.salt) : null
  if (review && code && review.code === code) return { reviewed: true, kinds }
  const redacted = redactAll(review ? body.slice(review.end).trimStart() : body, config.kinds, options)
  return { kinds, redacted, code }
}

function main() {
  const config = readConfig(path.join(__dirname, 'buddy-guard.json'))
  /** Pasta da conta que instalou o hook: o widget segue uma conta de cada vez. */
  const configDir = process.argv[2] || undefined
  const log = path.join(__dirname, LOG_NAME)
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
    if (!verdict || verdict.reviewed) {
      finished = true
      process.exitCode = 0
      // A liberação vai para o registro (hora e tipos); o widget não anima, porque não houve bloqueio.
      if (verdict) recordBlock(log, verdict.kinds, Date.now(), 'reviewed')
      return
    }
    if (verdict.message !== undefined) {
      block(verdict.message)
      if (!verdict.kinds) return
      recordBlock(log, verdict.kinds)
      notify(event.session_id, configDir, () => {})
      return
    }
    recordBlock(log, verdict.kinds)
    // Sem `process.exit`: o processo termina sozinho depois da cópia e do aviso, com o stderr já escrito.
    notify(event.session_id, configDir, () => {})
    const write = (copied) => block(blockMessage(verdict.kinds, config.lang, { ...verdict, copied }))
    if (config.copy) copyRedacted(verdict.redacted, write)
    else write(false)
  })
}

if (require.main === module) main()

module.exports = {
  KINDS,
  PERSONAL_KINDS,
  SENSITIVE_KINDS,
  DEFAULT_KINDS,
  LOG_NAME,
  CLIPBOARD_PS,
  normalize,
  tokens,
  nearPerson,
  buildAnchors,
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
  readConfig,
  recordBlock
}
