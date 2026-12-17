import type { Layer } from './draw'

/** O coração do clique: 1 s em cima da cabeça. Com o chapéu de festa, fica acima dele. */
export const HEART = ['pp.pp', 'ppppp', '.ppp.', '..p..'] as const
export const HEART_MS = 1_000

export const heart = (head: { x: number; y: number }, party: boolean): Layer => ({
  px: HEART,
  x: head.x + 5,
  y: head.y - HEART.length - (party ? 7 : 2)
})
