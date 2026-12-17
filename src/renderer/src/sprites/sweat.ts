import type { Layer } from './draw'

/**
 * Suor com o uso acima do alerta: uma gota que escorre do lado da cabeça (2 quadros a 2 fps). No pânico (95%+), outra do
 * outro lado e um tremor de 1 px a 4 Hz (sem tremor com movimento reduzido).
 */
/** Azul do cooler: a gota precisa aparecer no tema claro e no escuro. */
const DROP = ['u', 'u'] as const

/** Quadro da gota (0 ou 1) em \`t\`. */
export const sweatFrame = (t: number): number => Math.floor(t / 500) % 2

export function sweatDrops(head: { x: number; y: number }, frame: number, panic: boolean): Layer[] {
  const y = head.y + 5 + frame * 2
  const right: Layer = { px: DROP, x: head.x + 13, y }
  // A do outro lado escorre fora de passo, para não parecerem uma só.
  return panic ? [right, { px: DROP, x: head.x + 2, y: head.y + 5 + (1 - frame) * 2 }] : [right]
}

/** O tremor do pânico: 0 ou 1 px, trocando 8 vezes por segundo (4 idas e voltas). */
export const panicShake = (t: number): number => Math.floor(t / 125) % 2
