import { compose, fromMatrices, type Layer } from './draw'
import { ARM, ARM_LEFT_COL, ARM_RIGHT_COL, standing, STAND_ORIGIN, STAND_X, STAND_Y } from './parts'

/** Tonto (StopFailure): balança de um lado para o outro com estrelinhas girando em volta do chapéu. */
const STAR = ['.s.', 'sws', '.s.']
// Elipse em volta do chapéu: três estrelas, cada uma duas posições à frente da outra.
const ORBIT = [
  [-8, 0],
  [-4, -3],
  [4, -3],
  [8, 0],
  [4, 3],
  [-4, 3]
] as const
const CENTER = { x: 16, y: 14 }

function frame(step: number, dx: number) {
  const stars: Layer[] = [0, 2, 4].map((k) => {
    const [ox, oy] = ORBIT[(step + k) % ORBIT.length]
    return { px: STAR, x: CENTER.x + ox - 1, y: CENTER.y + oy - 1 }
  })
  return compose(
    ...standing(dx),
    { px: ARM, x: STAND_X + dx + ARM_LEFT_COL, y: STAND_Y + 7 },
    { px: ARM, x: STAND_X + dx + ARM_RIGHT_COL, y: STAND_Y + 9 },
    ...stars
  )
}

const SWAY = [0, 1, 1, 0, -1, -1]
export const dizzy = fromMatrices({ fps: 8, originX: STAND_ORIGIN, frames: SWAY.map((dx, i) => frame(i, dx)) })
