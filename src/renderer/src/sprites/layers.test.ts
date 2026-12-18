import { describe, expect, it } from 'vitest'
import type { Layer } from './draw'
import { ANIMATIONS } from './index'
import { FESTIVE_KINDS } from '../../../shared/festive'
import { HEART } from './heart'
import { vibeLayers } from './paint'
import { PARTY_HAT } from './party'
import { ART } from './types'

/** Os pixels pintados de uma camada. */
const pixelsOf = (l: Layer): { x: number; y: number }[] =>
  l.px.flatMap((row, r) => [...row].flatMap((c, i) => (c === '.' ? [] : [{ x: l.x + i, y: l.y + r }])))

const frames = Object.entries(ANIMATIONS).flatMap(([name, anim]) =>
  Array.from({ length: anim.frameCount }, (_, frame) => [name, frame, anim] as const)
)

/** Todas as camadas ligadas, em cada quadro possível das animadas (gota, "z"), com e sem o chapéu de festa e com cada roupa. */
const ALL = [0, 1, 2].flatMap((n) =>
  [false, true].flatMap((party) => [null, ...FESTIVE_KINDS].map((costume) => ({
    party,
    costume,
    sweat: n % 2,
    panic: true,
    bags: true,
    yawn: true,
    lamp: true,
    asleep: true,
    z: n,
    heart: true
  })))
)

describe('camadas da vida dos bonecos em todas as animações', () => {
  it.each(frames)('%s, quadro %i: chapéu, roupa, suor, olheiras, lanterna, "z" e coração cabem em 32×32', (_name, frame, anim) => {
    const head = anim.head!(frame)!
    for (const extras of ALL) {
      const { eyes, face, top, above } = vibeLayers(head, extras)
      for (const l of [...eyes, ...face, ...top, ...above]) {
        for (const p of pixelsOf(l)) {
          expect(p.x).toBeGreaterThanOrEqual(0)
          expect(p.x).toBeLessThan(ART)
          expect(p.y).toBeGreaterThanOrEqual(0)
          expect(p.y).toBeLessThan(ART)
        }
      }
    }
  })

  it('no alto do pulo do cheering, o chapéu de festa e o coração ainda cabem (não precisam ser cortados)', () => {
    const { cheering } = ANIMATIONS
    const top = Math.min(...Array.from({ length: cheering.frameCount }, (_, f) => cheering.head!(f)!.y))
    // O coração com o chapéu fica `HEART.length + 7` acima da cabeça: o ponto mais alto de tudo.
    expect(top - HEART.length - 7).toBeGreaterThanOrEqual(0)
    expect(top - PARTY_HAT.length).toBeGreaterThanOrEqual(0)
  })
})
