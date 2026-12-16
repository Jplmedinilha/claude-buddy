import type { Layer } from './draw'

/**
 * O bonequinho: um bichinho redondo laranja com chapéu de palha e óculos escuros.
 * Corpo 16 de largura; o centro fica na coluna 8. Os pés ficam numa linha separada (FEET).
 */
export const BODY = [
  '.....hhhhhh.....',
  '.....hhhhhh.....',
  '.....HHHHHH.....',
  '..hhhhhhhhhhhh..',
  '.....oooooo.....',
  '....oooooooo....',
  '...okwkkkkwkO...',
  '...okkkookkkO...',
  '...oooooooooO...',
  '...ooooOOoooO...',
  '...oooooooooO...',
  '....oooooooO....',
  '.....OOOOOO.....'
] as const

export const FEET = {
  stand: ['.....OO..OO.....'],
  strideA: ['....OO...OO.....'],
  strideB: ['.....OO....OO...']
} as const

/** Bracinho de 1×2, colado na lateral do corpo. */
export const ARM = ['o', 'o'] as const
export const ARM_LEFT_COL = 2
export const ARM_RIGHT_COL = 13

/** Corpo + pés com o canto superior esquerdo em (x, y); pés na linha y + 13. */
export function buddy(x: number, y: number, feet: readonly string[] = FEET.stand, feetY = y + 13): Layer[] {
  return [
    { px: BODY, x, y },
    { px: feet, x, y: feetY }
  ]
}

/** Em pé no chão do frame: corpo em (STAND_X, STAND_Y), pés na última linha, centro na coluna 16. */
export const STAND_X = 8
export const STAND_Y = 18
export const STAND_ORIGIN = STAND_X + 8
/** Mãos em pé, braços abaixados: coluna de cada braço e linha de cima. */
export const LEFT_HAND = { x: STAND_X + ARM_LEFT_COL, y: STAND_Y + 8 }
export const RIGHT_HAND = { x: STAND_X + ARM_RIGHT_COL, y: STAND_Y + 8 }

/** Corpo em pé, deslocado (`dx`, `dy`) para balanços; os pés só se mexem com `dx`. */
export function standing(dx = 0, dy = 0, feet: readonly string[] = FEET.stand): Layer[] {
  return buddy(STAND_X + dx, STAND_Y + dy, feet, STAND_Y + 13)
}

export const UMBRELLA = [
  '.....owwoow.....',
  '...woowwoowwo...',
  '..wwoowwoowwoo..',
  '.owwoowwoowwoow.',
  '.OOOOOOOOOOOOOO.'
] as const

export const CHAIR_BACK = [
  'bwwwwwwwwwwwwb',
  'bwwwwwwwwwwwwb',
  'bGGGGGGGGGGGGb',
  'bGGGGGGGGGGGGb',
  'bwwwwwwwwwwwwb',
  'bwwwwwwwwwwwwb',
  'bGGGGGGGGGGGGb',
  'bGGGGGGGGGGGGb',
  'bwwwwwwwwwwwwb'
] as const

export const CHAIR_SEAT_AND_LEGS = [
  'bbbbbbbbbbbbbbbbbb',
  '.b..............b.',
  '.b..............b.',
  '..b............b..',
  '..b............b..'
] as const

/** Long neck verde com rótulo branco e tampinha dourada (3×6). */
export const BEER = ['.s.', '.e.', 'eee', 'ewe', 'ewe', 'eee'] as const

/** Cooler azul de borda branca, aberto: gelo e gargalos aparecendo (10×8). */
export const COOLER = [
  '....s..s..',
  '.i..e.ie.i',
  'wwwwwwwwww',
  'uuuuuuuuuu',
  'uUuuuuuuUu',
  'uuuuuuuuuu',
  'uuuuuuuuuu',
  'UUUUUUUUUU'
] as const

export const WORKBENCH = [
  '......GGG....',
  '.......g.....',
  'bbbbbbbbbbbbb',
  'bbbbbbbbbbbbb',
  '.b.........b.',
  '.b.........b.',
  '.b.........b.',
  '.b.........b.',
  '.b.........b.'
] as const

export const column = (height: number, color = 'G'): string[] => Array.from({ length: height }, () => color)
