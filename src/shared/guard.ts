// A preferência do filtro de dados pessoais. Quem detecta é o hook (`hooks/buddy-guard.js`), que roda sem o app: aqui
// ficam só os tipos que a tela pode ligar e a validação do que vem do arquivo ou do renderer.

/** Os tipos de dado que o filtro sabe achar, na ordem da tela. A mesma lista de `KINDS` no hook (há teste). */
export const GUARD_KINDS = ['cpf', 'cnpj', 'card', 'email', 'phone', 'secret'] as const
export type GuardKind = (typeof GUARD_KINDS)[number]

/** Os tipos que existiam até a 0.6.x: quem salvou a preferência antes conhecia só estes. */
export const LEGACY_GUARD_KINDS: readonly GuardKind[] = ['cpf', 'card', 'email', 'phone']

export interface GuardPrefs {
  /** O hook está no `settings.json` de todas as contas. */
  enabled: boolean
  /** O que ele procura no prompt. */
  kinds: GuardKind[]
  /** Barra a leitura de arquivos sensíveis (`.env`, chaves, credenciais) pelo `PreToolUse` do Read e do Grep. */
  files: boolean
}

/**
 * Ligado, procurando tudo: na dúvida, o dado não sai do computador. Quem esbarra em falso positivo (e-mail e telefone em
 * código, dados de teste) desliga o tipo na tela. Vale só para quem nunca salvou a preferência.
 */
export const DEFAULT_GUARD: GuardPrefs = { enabled: true, kinds: [...GUARD_KINDS], files: true }

/** Uma conta do Claude Code e se o filtro está no `settings.json` dela, com a pasta dela no comando. */
export interface GuardAccount {
  dir: string
  label: string
  installed: boolean
}

/** As contas sem o filtro, com ele ligado. Desligado, nenhuma conta "falta". */
export const guardMissing = (enabled: boolean, accounts: readonly GuardAccount[]): GuardAccount[] =>
  enabled ? accounts.filter((a) => !a.installed) : []

// ---------- contador de bloqueios ----------

const DAY_MS = 86_400_000
/** A tela mostra os bloqueios da última semana. */
export const BLOCKS_WINDOW_MS = 7 * DAY_MS
/** O registro guarda 30 dias; o resto é apagado quando o main o lê. */
export const BLOCKS_KEEP_MS = 30 * DAY_MS

/** O que o registro conta: os tipos de dado do prompt e `file`, a leitura de um arquivo sensível. */
export const BLOCK_KINDS = [...GUARD_KINDS, 'file'] as const
export type BlockKind = (typeof BLOCK_KINDS)[number]

/** Os bloqueios da última semana: quantos e quantas vezes cada tipo apareceu (um prompt pode ter vários). */
export interface GuardBlocks {
  total: number
  kinds: Partial<Record<BlockKind, number>>
}

/**
 * Lê o registro do hook (`buddy-guard-log.jsonl`, uma linha `{ at, kinds }` por bloqueio). Linha estranha é ignorada.
 * `keep` são as linhas dos últimos 30 dias, para o main regravar o arquivo quando `pruned`.
 */
export function readBlocks(raw: string, now: number): { week: GuardBlocks; keep: string[]; pruned: boolean } {
  const week: GuardBlocks = { total: 0, kinds: {} }
  const keep: string[] = []
  const lines = raw.split('\n').filter((l) => l.trim() !== '')
  for (const line of lines) {
    let entry: unknown
    try {
      entry = JSON.parse(line)
    } catch {
      continue
    }
    const { at, kinds } = (entry ?? {}) as { at?: unknown; kinds?: unknown }
    if (typeof at !== 'number' || !Number.isFinite(at) || !Array.isArray(kinds)) continue
    if (now - at > BLOCKS_KEEP_MS) continue
    keep.push(line)
    if (now - at > BLOCKS_WINDOW_MS) continue
    week.total++
    for (const k of BLOCK_KINDS) if (kinds.includes(k)) week.kinds[k] = (week.kinds[k] ?? 0) + 1
  }
  return { week, keep, pruned: keep.length !== lines.length }
}

// ---------- testar um texto ----------

/** O maior texto que a tela manda para testar (o hook confere 1 MB em menos de 1 s; a tela não precisa de tanto). */
export const GUARD_TEST_MAX = 100_000

/** Confere o texto que a tela quer testar: só texto, até `GUARD_TEST_MAX`. */
export const parseGuardTest = (v: unknown): string | null =>
  typeof v === 'string' && v.length <= GUARD_TEST_MAX ? v : null

// ---------- preferência ----------

/**
 * Confere a preferência inteira. Tipo desconhecido ou repetido é descartado; a ordem é sempre a de `GUARD_KINDS`. Sem
 * `files` (salva antes da 0.7.0), os arquivos sensíveis ficam ligados, como o resto do padrão.
 */
export function parseGuard(v: unknown): GuardPrefs | null {
  if (typeof v !== 'object' || v === null) return null
  const { enabled, kinds, files } = v as Record<string, unknown>
  if (typeof enabled !== 'boolean' || !Array.isArray(kinds)) return null
  if (files !== undefined && typeof files !== 'boolean') return null
  return { enabled, kinds: GUARD_KINDS.filter((k) => kinds.includes(k)), files: files ?? true }
}

/**
 * A preferência salva, com os tipos que surgiram depois dela já ligados. `seen` são os tipos que a pessoa já tinha na
 * tela quando salvou: o que ela desmarcou continua desmarcado, e um tipo novo vem ligado (ninguém teve a chance de
 * desmarcá-lo). Arquivo sem `seen` (antes da 0.7.0): os tipos da 0.6.x.
 */
export function withNewKinds(prefs: GuardPrefs, seen: unknown): GuardPrefs {
  const known = Array.isArray(seen) ? seen : LEGACY_GUARD_KINDS
  return { ...prefs, kinds: GUARD_KINDS.filter((k) => prefs.kinds.includes(k) || !known.includes(k)) }
}
