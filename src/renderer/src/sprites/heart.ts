import type { Layer } from './draw'

/** O coração do clique: 1 s em cima da cabeça. Com chapéu de festa ou roupa, fica uma linha acima dele. */
export const HEART = ['pp.pp', 'ppppp', '.ppp.', '..p..'] as const
export const HEART_MS = 1_000

export const heart = (head: { x: number; y: number }, hatRows: number): Layer => ({
  px: HEART,
  x: head.x + 5,
  y: head.y - HEART.length - (hatRows ? hatRows + 1 : 2)
})
