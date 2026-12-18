import type { FestiveKind } from '../../../shared/festive'
import type { Layer } from './draw'

/**
 * A roupa de cada festa: o chapéu (`hat`) cobre o de palha e sobe `up` linhas acima da cabeça; o `body` fica na altura do
 * peito. Todas as linhas têm as 16 colunas do corpo, para entrar no mesmo encaixe pela cabeça (`Animation.head`).
 */
export const OUTFITS: Record<FestiveKind, { hat: readonly string[]; up: number; body: readonly string[] }> = {
  christmas: {
    up: 3,
    hat: [
      '.......rrrr.....',
      '......rrrrrrr...',
      '.....rrrrrrrrr..',
      '.....rrrrrrrww..',
      '.....rrrrrrrww..',
      '....rrrrrrrr....',
      '..wwwwwwwwwwww..'
    ],
    body: ['...rrwwrrwwrr...', '....rrwwrrww....', '.........rr.....']
  },
  newYear: {
    up: 5,
    hat: [
      '....gggggggg....',
      '....gGgggggg....',
      '....gGgggggg....',
      '....gGgggggg....',
      '....gGgggggg....',
      '....gggggggg....',
      '....ssssssss....',
      '....ssssssss....',
      '..gggggggggggg..'
    ],
    body: ['...ggssHHssgg...', '....gggwwggg....', '.....ggwwgg.....']
  },
  carnival: {
    up: 6,
    hat: [
      '.......ee.......',
      '....u..ee..p....',
      '....uu.ee.pp....',
      '..v.uu.ee.pp.r..',
      '..vv.uueepp.rr..',
      '..vvvuueepprrr..',
      '...vvuueepprr...',
      '...vvuueepprr...',
      '...vvuueepprr...',
      '..ssrssrrssrss..'
    ],
    body: ['...s.p.e.u.s....', '....s.u.p.s.....', '......ess.......']
  },
  easter: {
    up: 7,
    hat: [
      '....ww....ww....',
      '...wppw..wppw...',
      '...wppw..wppw...',
      '...wppw..wppw...',
      '...wppw..wppw...',
      '....wpw..wpw....',
      '....wwwwwwww....',
      '.....wwwwww.....',
      '.....wwwwww.....',
      '.....pppppp.....',
      '..wwwwwwwwwwww..'
    ],
    body: ['.....uu..uu.....', '.....uuuuuu.....', '.....uu..uu.....']
  },
  junina: {
    up: 2,
    hat: [
      '......h..h......',
      '.....hhhhhh.....',
      '.....hhChhh.....',
      '.....hhhhhh.....',
      '.....rwrwrw.....',
      '..hhChhhhhChhh..',
      '..h..h.h..h..h..'
    ],
    body: ['...rurwrurwru...', '....wrurwrur....', '.....urwruw.....']
  },
  halloween: {
    up: 7,
    hat: [
      '..........vv....',
      '........vvv.....',
      '.......vvv......',
      '.......vvvv.....',
      '......vvvvv.....',
      '......vvvvvv....',
      '.....vvvvvvv....',
      '.....vvvvvvv....',
      '.....kkksskk....',
      '.....kkksskk....',
      '..vvvvvvvvvvvv..'
    ],
    body: ['...vvv.ss.vvv...', '....vvv..vvv....', '.....vv..vv.....']
  }
}

/** O chapéu da festa sobre a cabeça em `head` (canto do corpo): a última linha cobre a aba do chapéu de palha. */
export const outfitHat = (head: { x: number; y: number }, kind: FestiveKind): Layer => ({
  px: OUTFITS[kind].hat,
  x: head.x,
  y: head.y - OUTFITS[kind].up
})

/** A roupa do peito (cachecol, gravata, colar...): abaixo da boca, que fica na linha 9 do corpo. */
export const outfitBody = (head: { x: number; y: number }, kind: FestiveKind): Layer => ({
  px: OUTFITS[kind].body,
  x: head.x,
  y: head.y + 10
})
