import { compose, fromMatrices, type Layer } from './draw'
import { ARM, LEFT_HAND, RIGHT_HAND, standing, STAND_ORIGIN } from './parts'

/** Digitando: atrás de um laptop, com a tela refletindo nos óculos e o "tec tec" das teclas. */
const LID: Layer = {
  px: ['gggggggggggg', 'gGGGGGGGGGGg', 'gGGGGwwGGGGg', 'gGGGGGGGGGGg', 'gggggggggggg'],
  x: 10,
  y: 26
}
const BASE: Layer = { px: ['gggggggggggggg'], x: 9, y: 31 }
// Reflexo da tela nas lentes, alternando como texto rolando.
const GLOW_A: Layer = { px: ['i....i'], x: 13, y: 25 }
const GLOW_B: Layer = { px: ['i....i'], x: 12, y: 25 }
const TICK_LEFT: Layer = { px: ['.w', 'w.'], x: 7, y: 23 }
const TICK_RIGHT: Layer = { px: ['w.', '.w'], x: 23, y: 23 }

const frame = (...extra: Layer[]) =>
  compose(...standing(), { px: ARM, ...LEFT_HAND }, { px: ARM, ...RIGHT_HAND }, LID, BASE, ...extra)

export const typing = fromMatrices({
  fps: 8,
  originX: STAND_ORIGIN,
  frames: [frame(GLOW_A, TICK_LEFT), frame(GLOW_B), frame(GLOW_A, TICK_RIGHT), frame(GLOW_B)]
})
