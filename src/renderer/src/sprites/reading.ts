import { compose, fromMatrices, type Layer } from './draw'
import { ARM, LEFT_HAND, RIGHT_HAND, standing, STAND_ORIGIN } from './parts'

/** Lendo: espia por cima de um livro azul aberto; de vez em quando vira a página. */
const BOOK: Layer = {
  px: ['wwwwwwwwww', 'uuuuUUuuuu', 'uwwuUUuwwu', 'uuuuUUuuuu', 'UUUUUUUUUU'],
  x: 11,
  y: 25
}
// A ponta da página passando da direita para a esquerda, por cima do livro.
const FLIP_1: Layer = { px: ['.w', 'w.'], x: 18, y: 23 }
const FLIP_2: Layer = { px: ['ww'], x: 15, y: 23 }
const FLIP_3: Layer = { px: ['w.', '.w'], x: 12, y: 23 }

const frame = (dy = 0, ...extra: Layer[]) =>
  compose(...standing(0, dy), { px: ARM, ...LEFT_HAND }, { px: ARM, ...RIGHT_HAND }, BOOK, ...extra)

const read = frame()
export const reading = fromMatrices({
  fps: 3,
  originX: STAND_ORIGIN,
  frames: [read, read, frame(1), read, frame(0, FLIP_1), frame(0, FLIP_2), frame(0, FLIP_3), read]
})
