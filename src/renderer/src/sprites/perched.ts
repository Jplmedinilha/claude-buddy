import { compose, fromMatrices, type Layer } from './draw'
import { ARM, BEER, BODY, STAND_ORIGIN } from './parts'

/**
 * Descanso do terceiro boneco: sentado na beirada do card, balançando as perninhas, com uma gelada.
 * A linha do chão (`baseY`) fica no assento, então as pernas passam da borda e ficam penduradas na frente do card.
 */
const BX = 8
const BY = 15
const SEAT = BY + 13

const LEGS = {
  down: ['.....O....O.....', '.....O....O.....', '....OO....OO....'],
  kickLeft: ['.....O....O.....', '....OO....O.....', '..........OO....'],
  kickRight: ['.....O....O.....', '.....O....OO....', '....OO..........']
} as const

/** Garrafa em pé na mão: a mão (2 px) em `x`, a garrafa logo à direita. */
const held = (x: number, y: number): Layer[] => [
  { px: BEER, x: x + 1, y },
  { px: ARM, x, y: y + 4 }
]
const REST = held(21, BY + 4)
const RAISED = held(21, BY + 1)
/** Garrafa inclinada com a tampinha na boca, como no `idle`. */
const SIP: Layer = { px: ['....ee', '...ewe', '..ewe.', '.ee.o.', '.e..o.', 's.....'], x: 17, y: BY + 3 }

const frame = (legs: readonly string[], ...hand: Layer[]) =>
  compose({ px: BODY, x: BX, y: BY }, { px: legs, x: BX, y: SEAT }, { px: ARM, x: BX + 2, y: BY + 8 }, ...hand)

export const perched = fromMatrices({
  fps: 2,
  originX: STAND_ORIGIN,
  baseY: SEAT,
  frames: [
    frame(LEGS.down, ...REST),
    frame(LEGS.kickLeft, ...REST),
    frame(LEGS.down, ...REST),
    frame(LEGS.kickRight, ...REST),
    frame(LEGS.down, ...REST),
    frame(LEGS.down, ...RAISED),
    frame(LEGS.down, SIP),
    frame(LEGS.down, SIP)
  ]
})
