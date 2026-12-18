// Os textos da seção Segurança que dependem do estado do filtro: o resultado do "Testar um texto" e o contador.
import { BLOCK_KINDS, type BlockKind, type GuardBlocks, type GuardKind, type GuardPrefs } from '../../../shared/guard'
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

/** O nome de um tipo do contador: os tipos de dado da tela e o arquivo sensível. */
const blockName = (k: BlockKind, t: Strings): string => (k === 'file' ? t.guardFileBlocks : t.guardKinds[k])

/**
 * "2 × CPF, 1 × E-mail. Guarda só…", ou só a explicação, sem bloqueio nenhum na semana. As liberações pelo "Eu revisei"
 * vêm no fim, à parte (não são bloqueios).
 */
export function blocksHint(blocks: GuardBlocks, t: Strings): string {
  const parts = BLOCK_KINDS.filter((k) => blocks.kinds[k]).map((k) => `${blocks.kinds[k]} × ${blockName(k, t)}`)
  const hint = parts.length > 0 ? t.guardBlocksDetail(parts.join(', ')) : t.guardBlocksHint
  return blocks.reviewed > 0 ? `${hint} ${t.guardReviewed(blocks.reviewed)}` : hint
}
