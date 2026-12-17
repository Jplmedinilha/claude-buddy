import type { Layer } from './draw'

/**
 * Cansaço da hora extra, em camadas no rosto (posição fixa a partir da cabeça): olheiras embaixo dos óculos, a boca
 * aberta do bocejo e a lanterna de cabeça (um pixel amarelo na fita do chapéu, sem brilho nenhum no canvas).
 */
export const eyeBags = (head: { x: number; y: number }): Layer[] => [
  { px: ['O'], x: head.x + 5, y: head.y + 8 },
  { px: ['O'], x: head.x + 10, y: head.y + 8 }
]

/** A boca (\`OO\` na linha 9 do corpo) aberta: 2×2 escuro. */
export const yawnMouth = (head: { x: number; y: number }): Layer => ({ px: ['kk', 'kk'], x: head.x + 7, y: head.y + 9 })

/** Bocejo de 1 s a cada ~20 s, com a fase de cada boneco (eles não bocejam todos juntos). */
export const YAWN_EVERY_MS = 20_000
export const YAWN_MS = 1_000
export const yawning = (t: number, slot: number): boolean => (((t + slot * 7_300) % YAWN_EVERY_MS) + YAWN_EVERY_MS) % YAWN_EVERY_MS < YAWN_MS

export const headlamp = (head: { x: number; y: number }): Layer => ({ px: ['s'], x: head.x + 7, y: head.y + 2 })
