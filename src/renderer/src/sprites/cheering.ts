import { compose, fromMatrices, type Layer } from './draw'
import { ARM, BODY, buddy, FEET, LEFT_HAND, RIGHT_HAND, STAND_ORIGIN, STAND_X, STAND_Y } from './parts'

/**
 * Comemoração (fogos, reset da sessão, clique). \`cheering\`: de pé, pula com os braços para cima (agacha, sobe, no alto,
 * cai). \`perchedCheering\`: sentado na beirada do card, balança as pernas e alterna os braços para cima. Os braços ficam
 * dentro da largura do chapéu: o espaço ocupado é o mesmo de quem está parado ali.
 */

/** Braço esquerdo para cima, em V: sai do ombro e passa por fora da aba do chapéu (o direito é o espelho). */
export const ARM_UP_LEFT = ['o.', 'o.', '.o', '.o'] as const
export const ARM_UP_RIGHT = ['.o', '.o', 'o.', 'o.'] as const
/** Braços para cima com o corpo em (x, y): as mãos ficam acima da aba. */
export const armsUp = (x: number, y: number): Layer[] => [
  { px: ARM_UP_LEFT, x: x + 1, y: y + 2 },
  { px: ARM_UP_RIGHT, x: x + 13, y: y + 2 }
]

/** O pulo: o corpo sobe \`lift\` px; os pés vão junto quando sai do chão. */
const jump = (lift: number, up: boolean) => {
  const y = STAND_Y - lift
  const feetY = lift > 0 ? y + 13 : STAND_Y + 13
  const arms = up
    ? armsUp(STAND_X, y)
    : [
        { px: ARM, x: LEFT_HAND.x, y: LEFT_HAND.y - lift },
        { px: ARM, x: RIGHT_HAND.x, y: RIGHT_HAND.y - lift }
      ]
  return compose(...buddy(STAND_X, y, FEET.stand, feetY), ...arms)
}

/** Agachado: o corpo desce 1 px por cima dos pés, braços para baixo. */
const crouch = compose({ px: BODY, x: STAND_X, y: STAND_Y + 1 }, { px: FEET.stand, x: STAND_X, y: STAND_Y + 13 }, {
  px: ARM,
  x: LEFT_HAND.x,
  y: LEFT_HAND.y + 1
}, { px: ARM, x: RIGHT_HAND.x, y: RIGHT_HAND.y + 1 })

/** Quanto ele sobe no alto do pulo (o chapéu de festa precisa caber em cima). */
export const CHEER_LIFT = 4

export const cheering = fromMatrices({
  fps: 8,
  originX: STAND_ORIGIN,
  frames: [crouch, jump(2, true), jump(CHEER_LIFT, true), jump(2, true)]
})

/** Um ciclo do pulo: o pulinho do clique e o susto de quem acorda. */
export const CHEER_CYCLE_MS = (cheering.frameCount / cheering.fps) * 1000

// ---------- sentado na beirada (mesmo lugar do perched) ----------
const PX = 8
const PY = 15
const SEAT = PY + 13
const KICK_L = ['.....O....O.....', '....OO....O.....', '..........OO....'] as const
const KICK_R = ['.....O....O.....', '.....O....OO....', '....OO..........'] as const

const perched = (left: boolean) =>
  compose(
    { px: BODY, x: PX, y: PY },
    { px: left ? KICK_L : KICK_R, x: PX, y: SEAT },
    // Um braço para cima, o outro para baixo, e trocam.
    { px: left ? ARM_UP_LEFT : ARM_UP_RIGHT, x: PX + (left ? 1 : 13), y: PY + 2 },
    { px: ARM, x: PX + (left ? 13 : 2), y: PY + 8 }
  )

export const perchedCheering = fromMatrices({
  fps: 4,
  originX: STAND_ORIGIN,
  baseY: SEAT,
  frames: [perched(true), perched(false), perched(true), perched(false)]
})
