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
import { shredding } from './shredding'
import { perched } from './perched'
import { helping, highFive, holding, patting, toasting } from './scenes'
import { gaming, perchedGaming } from './gaming'
import { cheering, perchedCheering } from './cheering'
import { stretching } from './stretching'
import { angry, flailing, stomping } from './angry'

/** Transições curtas (1–2 frames), tocadas uma vez entre um estado e outro. */
export const TRANSITIONS = ['standUp'] as const
/** Cenas a dois (veja `stage.ts`): um ajuda, segura, consola ou comemora com o outro. */
export const SCENES = ['helping', 'holding', 'patting', 'toasting', 'highFive'] as const
/**
 * Animações que não são estados do Claude Code: aparecem no caminho, na entrada de um estado, no descanso na beirada
 * do card (`perched`) ou nas cenas a dois.
 */
/**
 * Animações da vida dos bonecos, que também não vêm do Claude Code: videogame (o desenho troca `idle`/`perched` por eles,
 * veja `restAnim`), comemoração e alongamento (pedidos pelo palco).
 */
export const LIFE_MOVES = ['gaming', 'perchedGaming', 'cheering', 'perchedCheering', 'stretching'] as const
/** O boneco jogado pela tela (`FlightAnim`; o `dizzy` já é um estado): no ar, bravo parado e voltando a pé. */
export const THROW_MOVES = ['flailing', 'angry', 'stomping'] as const
export const MOVES = ['walk', 'grab', 'perched', ...SCENES, ...TRANSITIONS, ...LIFE_MOVES, ...THROW_MOVES] as const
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
  dizzy,
  shredding,
  perched,
  helping,
  holding,
  patting,
  toasting,
  highFive,
  gaming,
  perchedGaming,
  cheering,
  perchedCheering,
  stretching,
  flailing,
  angry,
  stomping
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
