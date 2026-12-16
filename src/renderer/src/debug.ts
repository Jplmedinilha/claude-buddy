import type { BuddyState, CrewMember } from '../../shared/types'
import type { Play } from './stage'

/** O que o painel de debug força: o estado do primeiro boneco e quantos bonecos aparecem (`null` = o de verdade). */
export interface DebugCrew {
  state: BuddyState | null
  size: number | null
}

/** Os bonecos com o que o debug força por cima. Bonecos a mais ficam parados. */
export function withDebug(crew: readonly CrewMember[], { state, size }: DebugCrew): CrewMember[] {
  let out = [...crew]
  if (size !== null) out = Array.from({ length: size }, (_, slot) => crew.find((m) => m.slot === slot) ?? { slot, state: 'idle' })
  if (state !== null) out = out.map((m, i) => (i === 0 ? { ...m, state } : m))
  return out
}

/** Para ver uma cena na hora, o primeiro boneco passa a fazer o que ela precisa (`undefined` = não muda). */
export const PLAY_SETUP: Record<Play, BuddyState | undefined> = {
  help: 'typing',
  hold: 'hammering',
  pat: 'dizzy',
  toast: 'idle',
  highFive: 'idle',
  shuffle: undefined
}
