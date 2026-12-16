import { compose, fromMatrices, type Layer } from './draw'
import { ARM, FEET, LEFT_HAND, RIGHT_HAND, standing, STAND_ORIGIN } from './parts'

/** Carregando: marcha no lugar com uma caixa de papelão pesada (MCP e outras ferramentas). */
const BOX = ['CCCCCCCCCC', 'ccccCCcccc', 'ccccCCcccc', 'cccccccccc', 'CCCCCCCCCC']

const frame = (dy: number, feet: readonly string[], drop?: number) =>
  compose(
    ...standing(0, dy, feet),
    { px: ARM, x: LEFT_HAND.x, y: LEFT_HAND.y + dy },
    { px: ARM, x: RIGHT_HAND.x, y: RIGHT_HAND.y + dy },
    { px: BOX, x: 11, y: 26 + dy },
    ...(drop === undefined ? [] : [{ px: ['i', 'i'], x: 22, y: drop }]) // gota de suor
  )

export const carrying = fromMatrices({
  fps: 6,
  originX: STAND_ORIGIN,
  frames: [frame(0, FEET.strideA), frame(-1, FEET.stand), frame(0, FEET.strideB, 20), frame(-1, FEET.stand, 22)]
})
