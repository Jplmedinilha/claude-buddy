/**
 * As roupas festivas: qual festa vale numa data e a validação da preferência. Lógica pura, sem relógio nem I/O.
 * Natal, Ano Novo, Junina e Halloween têm datas fixas ('MM-DD'); Carnaval e Páscoa seguem o domingo de Páscoa
 * (dias a partir dele), para acompanhar o calendário de cada ano.
 */

/** Na ordem do desempate: com duas festas começando no mesmo dia, vale a primeira daqui. */
export const FESTIVE_KINDS = ['christmas', 'newYear', 'carnival', 'easter', 'junina', 'halloween'] as const
export type FestiveKind = (typeof FESTIVE_KINDS)[number]

/** `'MM-DD'` nas festas fixas; dias a partir do domingo de Páscoa em `carnival` e `easter`. */
export type FestiveSpan = { start: string; end: string } | { start: number; end: number }

export const DEFAULT_SPANS: Record<FestiveKind, FestiveSpan> = {
  christmas: { start: '12-01', end: '12-25' },
  newYear: { start: '12-26', end: '01-01' },
  // Da sexta à terça de Carnaval.
  carnival: { start: -51, end: -47 },
  // Da segunda ao domingo de Páscoa.
  easter: { start: -6, end: 0 },
  junina: { start: '06-01', end: '06-30' },
  halloween: { start: '10-24', end: '10-31' }
}

export interface FestivePrefs {
  /** A chave geral: desligada, ninguém se veste. */
  enabled: boolean
  /** Festas desligadas uma a uma. */
  off: FestiveKind[]
  /** Datas que a pessoa mudou. O que falta vale `DEFAULT_SPANS`. */
  dates: Partial<Record<FestiveKind, FestiveSpan>>
}

export const DEFAULT_FESTIVE: FestivePrefs = { enabled: true, off: [], dates: {} }

/** Uma festa dura no máximo isto, contando o primeiro e o último dia. */
const MAX_DAYS = 60
/** Folga das festas móveis: o Carnaval pode ir de uns 60 dias antes até depois da Páscoa. */
const MAX_OFFSET = 366
const DAY_MS = 864e5

/** Festa que muda de data todo ano (Carnaval e Páscoa). */
export const isMoving = (kind: FestiveKind): boolean => kind === 'carnival' || kind === 'easter'

/** Número do dia pelos campos de calendário. Em UTC de propósito: o horário de verão não desloca a conta. */
const dayNum = (y: number, m: number, d: number): number => Date.UTC(y, m - 1, d) / DAY_MS

const iso = (n: number): string => new Date(n * DAY_MS).toISOString().slice(0, 10)

/** Domingo de Páscoa pelo algoritmo gregoriano anônimo (Meeus/Jones/Butcher). */
function easterNum(y: number): number {
  const a = y % 19
  const b = Math.floor(y / 100)
  const c = y % 100
  const d = Math.floor(b / 4)
  const e = b % 4
  const f = Math.floor((b + 8) / 25)
  const g = Math.floor((b - f + 1) / 3)
  const h = (19 * a + b - d - g + 15) % 30
  const i = Math.floor(c / 4)
  const k = c % 4
  const l = (32 + 2 * e + 2 * i - h - k) % 7
  const m = Math.floor((a + 11 * h + 22 * l) / 451)
  const month = Math.floor((h + l - 7 * m + 114) / 31)
  const day = ((h + l - 7 * m + 114) % 31) + 1
  return dayNum(y, month, day)
}

/** Lê 'AAAA-MM-DD' (o que o campo de data entrega) para o número do dia. Nunca lança; data que não existe vira null. */
function parseIso(s: unknown): { y: number; n: number } | null {
  if (typeof s !== 'string') return null
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s)
  if (!m) return null
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])]
  const n = dayNum(y, mo, d)
  return iso(n) === s ? { y, n } : null
}

/** 'MM-DD' válido. O 29/2 vale (o ano de referência é bissexto). */
function parseMd(s: unknown): { m: number; d: number } | null {
  if (typeof s !== 'string' || !/^\d{2}-\d{2}$/.test(s)) return null
  const [m, d] = [Number(s.slice(0, 2)), Number(s.slice(3))]
  return iso(dayNum(2000, m, d)) === `2000-${s}` ? { m, d } : null
}

/** Dias de uma festa fixa, contando os dois. Fim antes do começo no ano = vira o ano. */
function fixedLength(start: string, end: string): number | null {
  const s = parseMd(start)
  const e = parseMd(end)
  if (!s || !e) return null
  const from = dayNum(2000, s.m, s.d)
  const to = dayNum(end < start ? 2001 : 2000, e.m, e.d)
  return to - from + 1
}

/** Devolve a festa só se o formato e a duração valem para o tipo dela. */
function checkSpan(kind: FestiveKind, raw: unknown): FestiveSpan | null {
  if (typeof raw !== 'object' || raw === null) return null
  const { start, end } = raw as Record<string, unknown>
  if (isMoving(kind)) {
    if (!Number.isInteger(start) || !Number.isInteger(end)) return null
    const [s, e] = [start as number, end as number]
    if (Math.abs(s) > MAX_OFFSET || Math.abs(e) > MAX_OFFSET || e < s || e - s + 1 > MAX_DAYS) return null
    return { start: s, end: e }
  }
  if (typeof start !== 'string' || typeof end !== 'string') return null
  const len = fixedLength(start, end)
  return len !== null && len >= 1 && len <= MAX_DAYS ? { start, end } : null
}

/**
 * Valida a preferência lida do arquivo. Formato geral quebrado = `null`; festa desconhecida ou data quebrada só
 * tiram aquela entrada, o resto fica.
 */
export function parseFestive(raw: unknown): FestivePrefs | null {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return null
  const r = raw as Record<string, unknown>
  if (typeof r.enabled !== 'boolean' || !Array.isArray(r.off)) return null
  const off = FESTIVE_KINDS.filter((k) => (r.off as unknown[]).includes(k))
  const dates: FestivePrefs['dates'] = {}
  if (typeof r.dates === 'object' && r.dates !== null && !Array.isArray(r.dates)) {
    for (const kind of FESTIVE_KINDS) {
      const span = checkSpan(kind, (r.dates as Record<string, unknown>)[kind])
      if (span) dates[kind] = span
    }
  }
  return { enabled: r.enabled, off, dates }
}

/** A vez da festa no ano `y`, em números de dia. */
function occurrence(kind: FestiveKind, span: FestiveSpan, y: number): { start: number; end: number } {
  if (typeof span.start === 'number' && typeof span.end === 'number') {
    const easter = easterNum(y)
    return { start: easter + span.start, end: easter + span.end }
  }
  const [s, e] = [span.start as string, span.end as string]
  // 29/2 fora do ano bissexto: o Date empurra para 1/3.
  return {
    start: dayNum(y, Number(s.slice(0, 2)), Number(s.slice(3))),
    end: dayNum(e < s ? y + 1 : y, Number(e.slice(0, 2)), Number(e.slice(3)))
  }
}

/** A vez que ainda não acabou: a de um ano antes (festa que vira o ano), a deste ano ou a do seguinte. */
function current(kind: FestiveKind, prefs: FestivePrefs, today: Date): { start: number; end: number } {
  const t = dayNum(today.getFullYear(), today.getMonth() + 1, today.getDate())
  const span = prefs.dates[kind] ?? DEFAULT_SPANS[kind]
  const y = today.getFullYear()
  for (const year of [y - 1, y, y + 1]) {
    const o = occurrence(kind, span, year)
    if (o.end >= t) return o
  }
  return occurrence(kind, span, y + 1)
}

/** Qual festa vale na data, ou `null`. Duas no mesmo dia: a que começou por último, e no empate a ordem de `FESTIVE_KINDS`. */
export function festiveOn(date: Date, prefs: FestivePrefs): FestiveKind | null {
  if (!prefs.enabled) return null
  const t = dayNum(date.getFullYear(), date.getMonth() + 1, date.getDate())
  let best: FestiveKind | null = null
  let bestStart = -Infinity
  for (const kind of FESTIVE_KINDS) {
    if (prefs.off.includes(kind)) continue
    const o = current(kind, prefs, date)
    if (o.start <= t && o.start > bestStart) {
      best = kind
      bestStart = o.start
    }
  }
  return best
}

/** A vez atual ou a próxima da festa, em 'AAAA-MM-DD'. Serve de valor inicial dos campos de data da tela. */
export function festiveWindow(kind: FestiveKind, prefs: FestivePrefs, today: Date): { start: string; end: string } {
  const o = current(kind, prefs, today)
  return { start: iso(o.start), end: iso(o.end) }
}

/**
 * A preferência que sai de um rascunho de datas ('AAAA-MM-DD'), ou `null` se não há o que gravar: sem rascunho,
 * rascunho incompleto ou inválido, ou datas que já valem (inclusive só o ano diferente numa festa fixa). Datas
 * iguais às padrão tiram a festa de `dates`, porque a preferência guarda só o que a pessoa mudou. Não mexe em `prefs`.
 */
export function pendingFestive(
  kind: FestiveKind,
  draft: { start: string; end: string } | undefined,
  prefs: FestivePrefs
): FestivePrefs | null {
  const span = draft ? spanFrom(kind, draft.start, draft.end) : null
  if (!span) return null
  const { [kind]: current, ...others } = prefs.dates
  const same = (a: FestiveSpan | undefined, b: FestiveSpan): boolean => JSON.stringify(a) === JSON.stringify(b)
  if (same(DEFAULT_SPANS[kind], span)) return current === undefined ? null : { ...prefs, dates: others }
  if (same(current, span)) return null
  return { ...prefs, dates: { ...others, [kind]: span } }
}

/**
 * Converte o que a tela digitou ('AAAA-MM-DD') na festa a guardar, ou `null` se não vale (campo vazio, fim antes do
 * começo, mais de 60 dias). Nas móveis, os dias contam a partir da Páscoa do ano do começo.
 */
export function spanFrom(kind: FestiveKind, start: string, end: string): FestiveSpan | null {
  const s = parseIso(start)
  const e = parseIso(end)
  if (!s || !e) return null
  const candidate: FestiveSpan = isMoving(kind)
    ? { start: s.n - easterNum(s.y), end: e.n - easterNum(s.y) }
    : { start: start.slice(5), end: end.slice(5) }
  // A conta dos dias sai das datas inteiras, então "começo em janeiro, fim em dezembro" não passa por uma festa que vira o ano.
  if (e.n < s.n || e.n - s.n + 1 > MAX_DAYS) return null
  return checkSpan(kind, candidate)
}
