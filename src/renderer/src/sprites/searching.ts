import { compose, fromMatrices } from './draw'
import { standing, STAND_ORIGIN } from './parts'

/** Procurando: binóculo grande nos olhos, varrendo o horizonte de um lado para o outro. */
const BINOCULARS = ['.gggg..gggg.', 'gkuukggkuukg', 'gkuukggkuukg', '.gggg..gggg.']
const GLINT = ['............', '..w......w..', '............', '............']
// Braços subindo pelas laterais até os canos do binóculo.
const LEFT_ARM = ['o.', '.o']
const RIGHT_ARM = ['.o', 'o.']

const frame = (dx: number, glint = false) =>
  compose(
    ...standing(),
    { px: BINOCULARS, x: 10 + dx, y: 22 },
    ...(glint ? [{ px: GLINT, x: 10 + dx, y: 22 }] : []),
    { px: LEFT_ARM, x: 9 + dx, y: 25 },
    { px: RIGHT_ARM, x: 21 + dx, y: 25 }
  )

export const searching = fromMatrices({
  fps: 3,
  originX: STAND_ORIGIN,
  frames: [frame(0), frame(-1), frame(-1, true), frame(0), frame(1), frame(1, true)]
})
