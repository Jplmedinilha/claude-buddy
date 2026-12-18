// A preferência do filtro de dados pessoais. Quem detecta é o hook (`hooks/buddy-guard.js`), que roda sem o app: aqui
// ficam só os tipos que a tela pode ligar e a validação do que vem do arquivo ou do renderer.

/** Os tipos de dado que o filtro sabe achar, na ordem da tela. A mesma lista de `KINDS` no hook (há teste). */
export const GUARD_KINDS = ['cpf', 'card', 'email', 'phone'] as const
export type GuardKind = (typeof GUARD_KINDS)[number]

export interface GuardPrefs {
  /** O hook está no `settings.json` de todas as contas. */
  enabled: boolean
  /** O que ele procura. */
  kinds: GuardKind[]
}

/**
 * Ligado, procurando tudo: na dúvida, o dado não sai do computador. Quem esbarra em falso positivo (e-mail e telefone em
 * código, dados de teste) desliga o tipo na tela. Vale só para quem nunca salvou a preferência.
 */
export const DEFAULT_GUARD: GuardPrefs = { enabled: true, kinds: [...GUARD_KINDS] }

/** Uma conta do Claude Code e se o filtro está no `settings.json` dela, com a pasta dela no comando. */
export interface GuardAccount {
  dir: string
  label: string
  installed: boolean
}

/** As contas sem o filtro, com ele ligado. Desligado, nenhuma conta "falta". */
export const guardMissing = (enabled: boolean, accounts: readonly GuardAccount[]): GuardAccount[] =>
  enabled ? accounts.filter((a) => !a.installed) : []

/** Confere a preferência inteira. Tipo desconhecido ou repetido é descartado; a ordem é sempre a de `GUARD_KINDS`. */
export function parseGuard(v: unknown): GuardPrefs | null {
  if (typeof v !== 'object' || v === null) return null
  const { enabled, kinds } = v as Record<string, unknown>
  if (typeof enabled !== 'boolean' || !Array.isArray(kinds)) return null
  return { enabled, kinds: GUARD_KINDS.filter((k) => kinds.includes(k)) }
}
