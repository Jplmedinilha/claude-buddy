import { compose, fromMatrices, type Layer } from './draw'
import {
  ARM,
  ARM_LEFT_COL,
  ARM_RIGHT_COL,
  BEER,
  BODY,
  CHAIR_BACK,
  CHAIR_SEAT_AND_LEGS,
  column,
  COOLER,
  FEET,
  UMBRELLA
} from './parts'

/**
 * Sentado na cadeira de praia, com uma gelada; de vez em quando dá um gole.
 * A cadeira e o guarda-sol (`beachChair`) e o cooler (`cooler`) são objetos fixos, desenhados atrás
 * dele no mesmo lugar: quando ele sai para trabalhar, eles ficam esperando. Ao chegar, ele senta,
 * pega uma cerveja do cooler (`grab`, tocada uma vez) e só depois entra no loop do `idle`.
 * Ao sair, levanta (`standUp`) antes de andar.
 */
const BX = 9
const BY = 14
const ORIGIN = BX + 8

export const beachChair = fromMatrices({
  fps: 1,
  originX: ORIGIN,
  frames: [
    compose(
      { px: column(27), x: 16, y: 5 }, // haste do guarda-sol
      { px: UMBRELLA, x: 9, y: 0 },
      { px: CHAIR_BACK, x: 10, y: 18 },
      { px: CHAIR_SEAT_AND_LEGS, x: 8, y: 27 }
    )
  ]
})

/** Coluna (no espaço de arte da cadeira) onde começa o cooler, logo à direita do assento. */
export const COOLER_COL = 26
const COOLER_ROW = 24

/** Canvas próprio, porque passa da borda dos 32 px: a origem negativa o põe à direita da cadeira. */
export const cooler = fromMatrices({
  fps: 1,
  originX: ORIGIN - COOLER_COL,
  frames: [compose({ px: COOLER, x: 0, y: COOLER_ROW })]
})

/** A garrafa que ele vai pegar. Só existe nos frames antes de tirá-la do cooler. */
const NECK_IN_COOLER: Layer = { px: ['s', 'e'], x: COOLER_COL + 1, y: COOLER_ROW }

/** Garrafa em pé na mão: a mão (2 px) em `x`, a garrafa logo à direita. */
const held = (x: number, y: number): Layer[] => [
  { px: BEER, x: x + 1, y },
  { px: ARM, x, y: y + 4 }
]

const REST = held(BX + ARM_RIGHT_COL, BY + 4)
const RAISED = held(BX + ARM_RIGHT_COL, BY + 1)
/** Garrafa inclinada a 45° com a tampinha na boca; a mão segura por baixo. */
const SIP: Layer = { px: ['....ee', '...ewe', '..ewe.', '.ee.o.', '.e..o.', 's.....'], x: 18, y: 17 }
const FIZZ: Layer = { px: ['i.i', '.i.'], x: 23, y: 15 }

/** Corpo inclinado `lean` px para a direita (os pés ficam no assento) + braço esquerdo. */
const seated = (lean: number, by: number, ...extra: Layer[]) =>
  compose(
    { px: BODY, x: BX + lean, y: by },
    { px: FEET.stand, x: BX, y: BY + 13 },
    { px: ARM, x: BX + lean + ARM_LEFT_COL, y: by + 8 },
    ...extra
  )

/** Em pé na frente da cadeira (pés no chão) e meio agachado, a caminho do assento. */
const upright = (by: number, feetY: number, ...extra: Layer[]) =>
  compose(
    { px: BODY, x: BX, y: by },
    { px: FEET.stand, x: BX, y: feetY },
    { px: ARM, x: BX + ARM_LEFT_COL, y: by + 8 },
    { px: ARM, x: BX + ARM_RIGHT_COL, y: by + 8 },
    ...extra
  )
const stand = (...extra: Layer[]) => upright(BY + 4, BY + 17, ...extra)
const half = (...extra: Layer[]) => upright(BY + 2, BY + 15, ...extra)

const empty = seated(0, BY, { px: ARM, x: BX + ARM_RIGHT_COL, y: BY + 8 }, NECK_IN_COOLER)
const reach = seated(2, BY, { px: ['oo..', '..oo'], x: 24, y: 22 }, NECK_IN_COOLER)
const grip = seated(2, BY, NECK_IN_COOLER, { px: ['o...', '.oo.', '...o'], x: 24, y: 22 })
const lift = seated(1, BY, ...held(24, 16), { px: ['o'], x: 23, y: 22 })
const opened = seated(0, BY, ...REST, FIZZ)

export const grab = fromMatrices({
  fps: 4,
  originX: ORIGIN,
  frames: [stand(NECK_IN_COOLER), half(NECK_IN_COOLER), empty, reach, grip, lift, opened, opened]
})

/** Transição: levanta da cadeira antes de sair andando. */
export const standUp = fromMatrices({ fps: 6, originX: ORIGIN, frames: [half(), stand()] })

const rest = seated(0, BY, ...REST)
const breath = seated(0, BY + 1, ...REST)
const raise = seated(0, BY, ...RAISED)
const sip = seated(0, BY, SIP)

export const idle = fromMatrices({ fps: 2, originX: ORIGIN, frames: [rest, rest, breath, rest, raise, sip, sip, raise] })
