import { compose, fromMatrices } from './draw'
import { ARM, ARM_LEFT_COL, ARM_RIGHT_COL, buddy, FEET } from './parts'

/** Andando: passada alternada, balanço de 1 px e bracinhos balançando. */
const BX = 8
const BY = 18

const frame = (by: number, feet: readonly string[], leftUp: boolean, rightUp: boolean) =>
  compose(
    ...buddy(BX, by, feet),
    { px: ARM, x: BX + ARM_LEFT_COL, y: by + (leftUp ? 7 : 8) },
    { px: ARM, x: BX + ARM_RIGHT_COL, y: by + (rightUp ? 7 : 8) }
  )

export const walk = fromMatrices({
  fps: 8,
  originX: BX + 8,
  frames: [
    frame(BY, FEET.strideA, false, true),
    frame(BY - 1, FEET.stand, false, false),
    frame(BY, FEET.strideB, true, false),
    frame(BY - 1, FEET.stand, false, false)
  ]
})
