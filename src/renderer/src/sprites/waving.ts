import { compose, fromMatrices, type Layer } from './draw'
import { ARM, LEFT_HAND, standing, STAND_ORIGIN } from './parts'

/** Chamando atenção (Notification): balança uma placa "EI!" e acena com o outro braço. */
const SIGN = [
  'OOOOOOOOOOOOO',
  'OwkkkwwkwwkwO',
  'OwkwwwwkwwkwO',
  'OwkkwwwkwwkwO',
  'OwkwwwwkwwwwO',
  'OwkkkwwkwwkwO',
  'OOOOOOOOOOOOO'
]
/**
 * A vareta balança presa na mão: a metade de baixo fica parada ao lado da mão, e só a de cima (com a placa) vai para o
 * lado. Antes ela inteira deslizava, e num dos quadros a mão segurava o vazio.
 */
const STICK_LOW = Array.from({ length: 8 }, () => 'b')
const STICK_HIGH = Array.from({ length: 7 }, () => 'b')
const STICK_X = 23
const HOLD = ['.o', '.o', 'o.'] // mão na vareta, braço descendo até o ombro

const WAVE_DOWN: Layer = { px: ARM, ...LEFT_HAND }
const WAVE_UP: Layer = { px: ['o.', '.o'], x: LEFT_HAND.x - 1, y: LEFT_HAND.y - 2 }

const frame = (dx: number, wave: Layer) =>
  compose(
    ...standing(),
    { px: STICK_LOW, x: STICK_X, y: 17 },
    { px: STICK_HIGH, x: STICK_X + dx, y: 10 },
    { px: SIGN, x: 17 + dx, y: 3 },
    { px: HOLD, x: 21, y: 24 },
    wave
  )

export const waving = fromMatrices({
  fps: 4,
  originX: STAND_ORIGIN,
  frames: [frame(0, WAVE_DOWN), frame(1, WAVE_UP), frame(0, WAVE_DOWN), frame(-1, WAVE_UP)]
})
