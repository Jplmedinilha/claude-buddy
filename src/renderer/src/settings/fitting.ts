import type { Animation } from '../sprites/types'

/** O quadro de uma animação no provador em `t` ms. Parado (movimento reduzido), é sempre o primeiro. */
export function fittingFrame(anim: Pick<Animation, 'fps' | 'frameCount'>, t: number, still: boolean): number {
  if (still) return 0
  return Math.floor((Math.max(0, t) * anim.fps) / 1000) % anim.frameCount
}
