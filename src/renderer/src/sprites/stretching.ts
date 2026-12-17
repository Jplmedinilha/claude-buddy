import { armsUp } from './cheering'
import { compose, fromMatrices } from './draw'
import { BODY, FEET, STAND_ORIGIN, STAND_X, STAND_Y } from './parts'

/**
 * Alongamento depois de 1 h de trabalho: de pé na frente da cadeira, braços para cima, inclina para a esquerda, para a
 * direita e volta. 4 quadros a 2 fps (4 s, uma vez). Inclinar é o corpo e os braços irem 1 px para o lado e 1 px para
 * cima (o tronco esticado), com os pés parados.
 */
const pose = (side: -1 | 0 | 1) => {
  const x = STAND_X + side
  const y = STAND_Y - Math.abs(side)
  return compose({ px: BODY, x, y }, { px: FEET.stand, x: STAND_X, y: STAND_Y + 13 }, ...armsUp(x, y))
}

export const stretching = fromMatrices({
  fps: 2,
  originX: STAND_ORIGIN,
  frames: [pose(0), pose(-1), pose(1), pose(0)]
})

/** Quanto dura (uma vez só). */
export const STRETCH_MS = (stretching.frameCount / stretching.fps) * 1000
