import { compose, fromMatrices, type Layer } from './draw'
import { ARM, LEFT_HAND, RIGHT_HAND, standing, STAND_ORIGIN } from './parts'

/**
 * Triturando (o filtro de dados pessoais barrou o prompt): põe uma folha riscada na fragmentadora, o LED acende, as
 * tirinhas caem no cesto e saem estrelinhas de "feito". A fragmentadora fica à direita do corpo (colunas 24–31), dentro do
 * espaço que os pontos de trabalho já reservam.
 */
const SHREDDER_X = 24
/** Primeira linha da cabeça da fragmentadora: a folha some daqui para baixo (passa por trás dela). */
const TOP_Y = 23

const head = (led: boolean): string[] => [
  '.gggggg.',
  'gkkkkkkg', // a fenda
  'gGGGGGGg',
  led ? 'gGGGGrGg' : 'gGGGGgGg',
  'gggggggg'
]
const BIN = ['G......G', 'G......G', 'G......G', 'GGGGGGGG']
/** O que já foi triturado, no fundo do cesto. */
const PILE = '.w.ww.'

const PAPER = ['wwwww', 'wkkkw', 'wwwww', 'wkkww', 'wwwww', 'wkkkw']
/** A folha com o topo na linha `top`, cortada onde a fragmentadora começa. */
function paper(top: number): Layer[] {
  const rows = PAPER.slice(0, Math.max(0, TOP_Y - top))
  return rows.length > 0 ? [{ px: rows, x: SHREDDER_X + 1, y: top }] : []
}

/** Braço direito esticado até a borda da folha, com a mão na linha `hand` (o ombro fica na linha 24). */
const REACH: Record<number, Layer> = {
  20: { px: ['...o', '...o', '..o.', '.o..', 'o...'], x: RIGHT_HAND.x, y: 20 },
  21: { px: ['...o', '..o.', '.o..', 'o...'], x: RIGHT_HAND.x, y: 21 },
  22: { px: ['..oo', '.o..', 'o...'], x: RIGHT_HAND.x, y: 22 }
}
const LEFT_DOWN: Layer = { px: ARM, ...LEFT_HAND }
const RIGHT_DOWN: Layer = { px: ARM, ...RIGHT_HAND }
/** Os dois braços para cima, contente. */
const HOORAY: Layer[] = [
  { px: ['o.', '.o'], x: LEFT_HAND.x - 1, y: LEFT_HAND.y - 2 },
  { px: ['.o', 'o.'], x: RIGHT_HAND.x, y: RIGHT_HAND.y - 2 }
]
const STAR = ['.s.', 'sws', '.s.']

interface Step {
  /** Topo da folha; `null` = já foi triturada. */
  paperTop: number | null
  arms: Layer[]
  led: boolean
  /** Tirinhas caindo dentro do cesto (linhas 28 e 29). */
  falling: [string, string]
  sparkles: Layer[]
}

function frame({ paperTop, arms, led, falling, sparkles }: Step) {
  return compose(
    ...standing(),
    ...(paperTop === null ? [] : paper(paperTop)),
    { px: head(led), x: SHREDDER_X, y: TOP_Y },
    { px: BIN, x: SHREDDER_X, y: TOP_Y + 5 },
    { px: [falling[0], falling[1], PILE], x: SHREDDER_X + 1, y: TOP_Y + 5 },
    ...arms,
    ...sparkles
  )
}

const NONE = '......'
const STEPS: Step[] = [
  { paperTop: 17, arms: [LEFT_DOWN, REACH[20]], led: false, falling: [NONE, NONE], sparkles: [] },
  { paperTop: 19, arms: [LEFT_DOWN, REACH[21]], led: true, falling: [NONE, NONE], sparkles: [] },
  { paperTop: 21, arms: [LEFT_DOWN, REACH[22]], led: true, falling: ['w.w.w.', NONE], sparkles: [] },
  { paperTop: null, arms: [LEFT_DOWN, RIGHT_DOWN], led: true, falling: ['.w.w.w', 'w.w.w.'], sparkles: [] },
  {
    paperTop: null,
    arms: [LEFT_DOWN, RIGHT_DOWN],
    led: false,
    falling: [NONE, '.w.w.w'],
    sparkles: [{ px: STAR, x: 26, y: 18 }]
  },
  {
    paperTop: null,
    arms: HOORAY,
    led: false,
    falling: [NONE, NONE],
    sparkles: [
      { px: ['s'], x: 25, y: 16 },
      { px: ['s'], x: 30, y: 19 },
      { px: STAR, x: 27, y: 14 }
    ]
  }
]

export const shredding = fromMatrices({ fps: 5, originX: STAND_ORIGIN, frames: STEPS.map(frame) })
