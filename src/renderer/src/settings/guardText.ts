// Os textos da seção Segurança que dependem do estado do filtro: o resultado do "Testar um texto" e o contador.
import { GUARD_KINDS, type GuardBlocks, type GuardKind, type GuardPrefs } from '../../../shared/guard'
import type { Strings } from '../../../shared/i18n'

const names = (list: readonly GuardKind[], t: Strings): string => list.map((k) => t.guardKinds[k]).join(', ')

/** O hook barraria o prompt com estes tipos achados: o filtro está ligado e pelo menos um deles está marcado. */
export const wouldBlock = (found: readonly GuardKind[], guard: GuardPrefs): boolean =>
  guard.enabled && found.some((k) => guard.kinds.includes(k))

/** O que o teste diz: barrado (tipos marcados), passaria (nada, ou só tipos desmarcados) ou filtro desligado. */
export function guardTestResult(found: readonly GuardKind[], guard: GuardPrefs, t: Strings): string {
  if (found.length === 0) return t.guardTestPass
  if (!guard.enabled) return t.guardTestFilterOff(names(found, t))
  const on = found.filter((k) => guard.kinds.includes(k))
  const off = found.filter((k) => !guard.kinds.includes(k))
  if (on.length === 0) return t.guardTestOnlyUnticked(names(off, t))
  return off.length > 0 ? `${t.guardTestBlock(names(on, t))} ${t.guardTestUnticked(names(off, t))}` : t.guardTestBlock(names(on, t))
}

/** "2 × CPF, 1 × E-mail. Guarda só…", ou só a explicação, sem bloqueio nenhum na semana. */
export function blocksHint(blocks: GuardBlocks, t: Strings): string {
  const parts = GUARD_KINDS.filter((k) => blocks.kinds[k]).map((k) => `${blocks.kinds[k]} × ${t.guardKinds[k]}`)
  return parts.length > 0 ? t.guardBlocksDetail(parts.join(', ')) : t.guardBlocksHint
}
