import { compose, fromMatrices, type Layer } from './draw'
import { ARM, BEER, LEFT_HAND, standing, STAND_ORIGIN } from './parts'

/**
 * Cenas a dois. Todas olham para a direita: o boneco da direita usa o mesmo desenho espelhado.
 * As distâncias entre os dois ficam em `stage.ts` (`SCENE_GAP`); os desenhos foram feitos para elas.
 */

const LEFT_ARM: Layer = { px: ARM, ...LEFT_HAND }
const frame = (...extra: Layer[]) => compose(...standing(), LEFT_ARM, ...extra)

/** Ajudando: aponta a tela do notebook do colega com uma varetinha e às vezes solta um "!". */
const POINTER_A: Layer = { px: ['oogg....', '....gg..', '......g.'], x: 21, y: 26 }
const POINTER_B: Layer = { px: ['ooggg...', '.....gg.', '.......g'], x: 21, y: 26 }
const BUBBLE: Layer = {
  px: ['.wwwww.', 'wwwkwww', 'wwwkwww', 'wwwwwww', 'wwwkwww', '.wwwww.', '.w.....'],
  x: 20,
  y: 9
}

export const helping = fromMatrices({
  fps: 4,
  originX: STAND_ORIGIN,
  frames: [
    frame(POINTER_A),
    frame(POINTER_B),
    frame(POINTER_A),
    frame(POINTER_B),
    frame(POINTER_A, BUBBLE),
    frame(POINTER_B, BUBBLE),
    frame(POINTER_A, BUBBLE),
    frame(POINTER_A)
  ]
})

/** Segurando a bancada de quem martela: braço esticado até a ponta da tábua, tremendo nas marteladas, suando. */
const GRIP: Layer = { px: ['..o', 'ooo'], x: 21, y: 25 }
const SHAKE: Layer = { px: ['w.w'], x: 22, y: 23 }
const sweat = (y: number): Layer => ({ px: ['i', 'i'], x: 9, y })

export const holding = fromMatrices({
  fps: 5,
  originX: STAND_ORIGIN,
  frames: [frame(GRIP), frame(GRIP), frame(GRIP, SHAKE), frame(GRIP), frame(GRIP, sweat(22)), frame(GRIP, sweat(24))]
})

/** Tapinha nas costas de quem ficou tonto, com um coraçãozinho de vez em quando. */
const PAT_UP: Layer = { px: ['...o', 'ooo.'], x: 21, y: 24 }
const PAT_DOWN: Layer = { px: ['ooo.', '...o'], x: 21, y: 25 }
const HEART: Layer = { px: ['oo.oo', 'ooooo', '.ooo.', '..o..'], x: 22, y: 11 }

export const patting = fromMatrices({
  fps: 4,
  originX: STAND_ORIGIN,
  frames: [frame(PAT_UP), frame(PAT_DOWN), frame(PAT_UP), frame(PAT_DOWN), frame(PAT_UP, HEART), frame(PAT_DOWN, HEART)]
})

/** Brinde: levanta a garrafa, as duas se encontram no meio (com faísca e espuma), um gole, e de novo. */
const held = (x: number, y: number): Layer[] => [
  { px: BEER, x: x + 1, y },
  { px: ARM, x, y: y + 4 }
]
const REST = held(21, 22)
const RAISED = held(21, 19)
/** Garrafa inclinada para o meio: a tampinha fica na coluna 25 e encosta na do outro (coluna 26, espelhada). */
const CLINK: Layer = { px: ['.....s', '....ee', '...ewe', '..ewe.', '..ee..', '.o....', '.o....'], x: 20, y: 17 }
const SPARK: Layer = { px: ['s..s', '.ii.'], x: 24, y: 15 }
const SIP: Layer = { px: ['....ee', '...ewe', '..ewe.', '.ee.o.', '.e..o.', 's.....'], x: 17, y: 21 }

export const toasting = fromMatrices({
  fps: 4,
  originX: STAND_ORIGIN,
  frames: [
    frame(...REST),
    frame(...RAISED),
    frame(CLINK, SPARK),
    frame(CLINK, SPARK),
    frame(...RAISED),
    frame(SIP),
    frame(SIP),
    frame(...REST)
  ]
})

/** Toca-aqui: arma o braço, as mãos se encontram no meio (coluna 23, a do outro na 24) e sai faísca. */
const ARM_DOWN: Layer = { px: ARM, x: 21, y: 26 }
const WIND: Layer = { px: ['oo', 'oo', '.o', '.o', '.o', '.o', 'o.'], x: 21, y: 18 }
const SLAP: Layer = { px: ['.oo', '.oo', '.o.', '.o.', 'o..'], x: 21, y: 20 }
const BURST: Layer = { px: ['s..s', '.ss.'], x: 22, y: 17 }

export const highFive = fromMatrices({
  fps: 5,
  originX: STAND_ORIGIN,
  frames: [frame(ARM_DOWN), frame(WIND), frame(SLAP, BURST), frame(SLAP, BURST), frame(SLAP), frame(ARM_DOWN)]
})
