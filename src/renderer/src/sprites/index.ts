import type { BuddyState } from '../../../shared/types'
import type { Animation } from './types'
import { grab, idle, standUp } from './idle'
import { hammering } from './hammering'
import { walk } from './walk'
import { thinking } from './thinking'
import { reading } from './reading'
import { typing } from './typing'
import { searching } from './searching'
import { delegating } from './delegating'
import { carrying } from './carrying'
import { waving } from './waving'
import { dizzy } from './dizzy'

/** Transições curtas (1–2 frames), tocadas uma vez entre um estado e outro. */
export const TRANSITIONS = ['standUp'] as const
/** Animações que não são estados do Claude Code: aparecem só no caminho ou na entrada de um estado. */
export const MOVES = ['walk', 'grab', ...TRANSITIONS] as const
export type AnimName = BuddyState | (typeof MOVES)[number]

export const ANIMATIONS: Record<AnimName, Animation> = {
  idle,
  grab,
  standUp,
  walk,
  thinking,
  hammering,
  reading,
  typing,
  searching,
  delegating,
  carrying,
  waving,
  dizzy
}

export const animationFor = (name: AnimName): Animation => ANIMATIONS[name]

/** Entrada tocada uma vez antes do loop: chegou na cadeira, pega uma cerveja antes de bebericar. */
const INTROS: Partial<Record<AnimName, AnimName>> = { idle: 'grab' }

/** Qual animação e qual frame mostrar `elapsedMs` depois de começar `name` (entrada, depois loop). */
export function poseAt(name: AnimName, elapsedMs: number): { name: AnimName; frame: number } {
  const intro = INTROS[name]
  if (intro) {
    const a = animationFor(intro)
    const introMs = (a.frameCount / a.fps) * 1000
    if (elapsedMs < introMs) return { name: intro, frame: Math.min(a.frameCount - 1, Math.floor((elapsedMs / 1000) * a.fps)) }
    elapsedMs -= introMs
  }
  const a = animationFor(name)
  return { name, frame: Math.floor((elapsedMs / 1000) * a.fps) % a.frameCount }
}
