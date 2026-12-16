import { compose, fromMatrices, type Layer } from './draw'
import { ARM, LEFT_HAND, standing, STAND_ORIGIN } from './parts'

/** Pensando: coça a cabeça enquanto um balão de pensamento cresce e ganha reticências. */
const CLOUD: Layer = {
  px: ['..wwwww..', '.wwwwwww.', 'wwwwwwwww', 'wwwwwwwww', '.wwwwwww.', '..wwwww..'],
  x: 22,
  y: 3
}
const TRAIL_1: Layer = { px: ['w'], x: 22, y: 15 }
const TRAIL_2: Layer = { px: ['ww', 'ww'], x: 23, y: 11 }
const dots = (n: number): Layer => ({ px: ['k.k.k'.slice(0, n * 2 - 1)], x: 24, y: 6 })

// Braço direito subindo pela lateral até a aba do chapéu, alternando a altura (coçando).
const SCRATCH_A: Layer = { px: ['o', 'o', 'o', 'o'], x: 21, y: 22 }
const SCRATCH_B: Layer = { px: ['o', 'o', 'o'], x: 21, y: 24 }

const frame = (scratch: Layer, ...extra: Layer[]) => compose(...standing(), { px: ARM, ...LEFT_HAND }, scratch, ...extra)

export const thinking = fromMatrices({
  fps: 3,
  originX: STAND_ORIGIN,
  frames: [
    frame(SCRATCH_A, TRAIL_1),
    frame(SCRATCH_B, TRAIL_1, TRAIL_2),
    frame(SCRATCH_A, TRAIL_1, TRAIL_2, CLOUD),
    frame(SCRATCH_B, TRAIL_1, TRAIL_2, CLOUD, dots(1)),
    frame(SCRATCH_A, TRAIL_1, TRAIL_2, CLOUD, dots(2)),
    frame(SCRATCH_B, TRAIL_1, TRAIL_2, CLOUD, dots(3))
  ]
})
