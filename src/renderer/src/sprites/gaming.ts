import { compose, fromMatrices, type Layer } from './draw'
import { ARM, ARM_LEFT_COL, ARM_RIGHT_COL, BODY, FEET, STAND_ORIGIN } from './parts'

/**
 * Videogame de manhã (antes de \`beerAt\`): sentado na cadeira (\`gaming\`) ou na beirada do card (\`perchedGaming\`) com um
 * portátil genérico nas mãos, na altura da barriga (a boca fica livre para o microfone do headset). Os polegares mexem e a
 * tela pisca. Os mesmos lugares e a mesma origem de \`idle\` e \`perched\`: o palco nem sabe que é videogame.
 */

/** O portátil (8×3): corpo cinza escuro, tela clara e um botão de cada lado. */
const SCREEN_A = ['gggggggg', 'gsiiiiwg', 'gggggggg'] as const
const SCREEN_B = ['gggggggg', 'gsiwiiwg', 'gggggggg'] as const

/** Portátil com o canto em (x, y) e os polegares (por cima da borda) na posição da vez. */
const handheld = (x: number, y: number, b: boolean): Layer[] => [
  { px: b ? SCREEN_B : SCREEN_A, x, y },
  // Os braços descem do ombro até as pontas do portátil; os polegares ficam em cima dele.
  { px: b ? ['o....o..'] : ['.o....o.'], x, y: y - 1 }
]

// ---------- na cadeira (mesmo desenho do idle: veja idle.ts) ----------
const BX = 9
const BY = 14

const seated = (b: boolean, breath = 0) =>
  compose(
    { px: BODY, x: BX, y: BY + breath },
    { px: FEET.stand, x: BX, y: BY + 13 },
    { px: ARM, x: BX + ARM_LEFT_COL, y: BY + 8 + breath },
    { px: ARM, x: BX + ARM_RIGHT_COL, y: BY + 8 + breath },
    ...handheld(BX + 4, BY + 10, b)
  )

export const gaming = fromMatrices({
  fps: 4,
  originX: BX + 8,
  frames: [seated(false), seated(true), seated(false), seated(true, 0)]
})

// ---------- na beirada (mesmo desenho do perched: veja perched.ts) ----------
const PX = 8
const PY = 15
const SEAT = PY + 13
const LEGS = ['.....O....O.....', '.....O....O.....', '....OO....OO....'] as const

const perchedFrame = (b: boolean) =>
  compose(
    { px: BODY, x: PX, y: PY },
    { px: LEGS, x: PX, y: SEAT },
    { px: ARM, x: PX + ARM_LEFT_COL, y: PY + 8 },
    { px: ARM, x: PX + ARM_RIGHT_COL, y: PY + 8 },
    ...handheld(PX + 4, PY + 10, b)
  )

export const perchedGaming = fromMatrices({
  fps: 4,
  originX: STAND_ORIGIN,
  baseY: SEAT,
  frames: [perchedFrame(false), perchedFrame(true), perchedFrame(false), perchedFrame(true)]
})
