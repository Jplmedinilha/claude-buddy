import { armsUp } from './cheering'
import { compose, fromMatrices, type Layer } from './draw'
import { ARM, ARM_LEFT_COL, ARM_RIGHT_COL, buddy, FEET, STAND_ORIGIN, STAND_X, STAND_Y } from './parts'

/**
 * O boneco jogado pela tela (`FlightAnim`): `flailing` se debate no ar, `angry` fica bravo parado batendo o pé e
 * `stomping` volta andando bravo. O tonto entre um e outro é o `dizzy`.
 */

/** Braços abaixados com o corpo na linha `y`; na passada, um deles fica 1 px mais alto. */
const armsDown = (y: number, leftUp = false, rightUp = false): Layer[] => [
  { px: ARM, x: STAND_X + ARM_LEFT_COL, y: y + (leftUp ? 7 : 8) },
  { px: ARM, x: STAND_X + ARM_RIGHT_COL, y: y + (rightUp ? 7 : 8) }
]

// ---------- no ar ----------
/** O corpo fica 1 px acima de quem está em pé: sobra espaço para as pernas esticarem. */
const AIR_Y = STAND_Y - 1
/** Boca aberta de susto, por cima da boca do corpo. */
const SHOUT: Layer = { px: ['kk', 'kk'], x: STAND_X + 7, y: AIR_Y + 9 }

const flail = (up: boolean, feet: readonly string[]) =>
  compose(...buddy(STAND_X, AIR_Y, [...FEET.stand, ...feet]), SHOUT, ...(up ? armsUp(STAND_X, AIR_Y) : armsDown(AIR_Y)))

export const flailing = fromMatrices({
  fps: 8,
  originX: STAND_ORIGIN,
  frames: [flail(true, FEET.strideA), flail(false, FEET.strideB), flail(true, FEET.strideB), flail(false, FEET.strideA)]
})

// ---------- bravo ----------
/**
 * Rosto por cima do corpo, a partir da linha 4: vermelho, sobrancelhas em V acima dos óculos e boca cerrada. A sombra
 * (`O`) embaixo separa o vermelho do corpo também no boneco mais avermelhado.
 */
const FACE = [
  '.....rrrrrr.....',
  '....rkrrrrkr....',
  '...rrkkrrkkrO...',
  '...rkwkkkkwkO...',
  '...rkkkrrkkkO...',
  '...rrrrrrrrrO...',
  '...OrrkkkkrOO...',
  '....OOOOOOOO....'
] as const

/** Fumacinha do lado direito do chapéu (a outra é o espelho): nasce, cresce e se desfaz, subindo a cada quadro. */
const PUFFS = [
  { px: ['GG', 'GG'], x: 15, y: -1 },
  { px: ['.GG.', 'GwwG', 'GwGG', '.GG.'], x: 14, y: -5 },
  { px: ['.GG..', 'GwwG.', 'GwwGG', '.GGG.'], x: 14, y: -8 },
  { px: ['.G.', '...', 'G.G'], x: 15, y: -10 }
] as const

const steam = (step: number): Layer[] => {
  const { px, x, y } = PUFFS[step]
  const mirrored = px.map((row) => [...row].reverse().join(''))
  return [
    { px, x: STAND_X + x, y: STAND_Y + y },
    { px: mirrored, x: STAND_X + 16 - x - px[0].length, y: STAND_Y + y }
  ]
}

/** Corpo bravo na linha `y`, com a fumaça no passo `step` (ela não balança com o corpo). */
const furious = (step: number, y: number, feet: readonly string[], arms: Layer[]) =>
  compose(...buddy(STAND_X, y, feet), { px: FACE, x: STAND_X, y: y + 4 }, ...arms, ...steam(step))

/** A batida: o pé da direita no ar, com a ponta para fora, e de volta ao chão. As pernas tomam 1 px a mais de altura. */
const FOOT_UP = ['.....OO..OOO....', '.....OO.........'] as const
const FOOT_DOWN = [...FEET.stand, '.....OO..OOO....'] as const

const tap = (step: number) =>
  furious(step, STAND_Y - 1, step % 2 === 0 ? FOOT_UP : FOOT_DOWN, armsDown(STAND_Y - 1))

export const angry = fromMatrices({ fps: 6, originX: STAND_ORIGIN, frames: [0, 1, 2, 3].map(tap) })

/** A passada do `walk`. */
const stomp = (step: number, y: number, feet: readonly string[], leftUp = false, rightUp = false) =>
  furious(step, y, feet, armsDown(y, leftUp, rightUp))

export const stomping = fromMatrices({
  fps: 8,
  originX: STAND_ORIGIN,
  frames: [
    stomp(0, STAND_Y, FEET.strideA, false, true),
    stomp(1, STAND_Y - 1, FEET.stand),
    stomp(2, STAND_Y, FEET.strideB, true, false),
    stomp(3, STAND_Y - 1, FEET.stand)
  ]
})
