import { compose, fromMatrices, type Layer } from './draw'
import { ARM, ARM_LEFT_COL, buddy, WORKBENCH } from './parts'

/** Martelando um prego na bancada. O braço direito faz parte de cada pose do martelo. */
const BX = 2
const BY = 18

const BENCH: Layer = { px: WORKBENCH, x: 18, y: 23 }

const UP: Layer = { px: ['gggg', 'gggg', '.b..', '.b..', '.b..', '.b..', '.b..', '.o..', '.o..'], x: 14, y: 17 }
const MID: Layer = { px: ['....gg', '...bgg', '..b...', '.b....', 'b.....', 'o.....', 'o.....'], x: 15, y: 19 }
const DOWN: Layer = {
  px: ['.........gg', '.........gg', '......bbbgg', '...bbb.....', '.bb........', 'o..........', 'o..........'],
  x: 15,
  y: 20
}
const SPARKS: Layer = { px: ['w.....', '.s..s.', '......', '.....s'], x: 22, y: 18 }

const frame = (hammer: Layer[], by = BY) =>
  compose(BENCH, ...buddy(BX, by, undefined, BY + 13), { px: ARM, x: BX + ARM_LEFT_COL, y: by + 8 }, ...hammer)

const up = frame([UP])
const mid = frame([MID])
const down = frame([DOWN])
const impact = frame([DOWN, SPARKS], BY + 1)

export const hammering = fromMatrices({ fps: 10, originX: BX + 8, frames: [up, up, mid, down, impact, down] })
