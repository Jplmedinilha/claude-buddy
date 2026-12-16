import { compose, fromMatrices, type Layer } from './draw'
import { ARM, RIGHT_HAND, standing, STAND_ORIGIN } from './parts'

/** Delegando: apito na boca e o braço apontando, mandando o time trabalhar. */
const WHISTLE: Layer = { px: ['gGGG', '.GGG'], x: 15, y: 27 }
const POINT_UP: Layer = { px: ['o..', '.o.', '..o'], x: 8, y: 24 }
const POINT_OUT: Layer = { px: ['ooo'], x: 8, y: 26 }
const WAVE_1: Layer = { px: ['w.', '.w', '.w', 'w.'], x: 23, y: 25 }
const WAVE_2: Layer = { px: ['w..', '.w.', '..w', '..w', '.w.', 'w..'], x: 26, y: 24 }

const frame = (arm: Layer, ...extra: Layer[]) =>
  compose(...standing(), { px: ARM, ...RIGHT_HAND }, arm, WHISTLE, ...extra)

export const delegating = fromMatrices({
  fps: 5,
  originX: STAND_ORIGIN,
  frames: [
    frame(POINT_UP),
    frame(POINT_UP, WAVE_1),
    frame(POINT_OUT, WAVE_1, WAVE_2),
    frame(POINT_OUT, WAVE_2),
    frame(POINT_UP),
    frame(POINT_UP)
  ]
})
