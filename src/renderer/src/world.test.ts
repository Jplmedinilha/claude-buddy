import { describe, expect, it } from 'vitest'
import { cardFor, WIN } from '../../shared/layout'
import { floorY, pathTo, pointAt, spotFor } from './world'

describe('cardFor', () => {
  it('normal continua do mesmo tamanho; compacto é menor e divide o canto inferior esquerdo', () => {
    const normal = cardFor(false)
    const compact = cardFor(true)
    expect(normal).toEqual({ x: 100, y: WIN.h - 104, w: 360, h: 104 })
    expect(compact.x).toBe(normal.x)
    expect(compact.y + compact.h).toBe(normal.y + normal.h)
    expect(compact.w).toBeLessThan(normal.w)
    expect(compact.h).toBeLessThan(normal.h)
  })
  it('o ponto de trabalho do card normal não mudou', () => {
    expect(spotFor('hammering', cardFor(false)).x).toBe(330)
  })
})

describe.each([
  ['normal', cardFor(false)],
  ['compacto', cardFor(true)]
])('card %s', (_mode, CARD) => {
  describe('spotFor', () => {
    it('idle fica no chão, encostado no canto direito do card; trabalho fica em cima do card', () => {
      const idle = spotFor('idle', CARD)
      expect(idle.floor).toBe('ground')
      expect(idle.x).toBeGreaterThan(CARD.x + CARD.w + 5)
      expect(idle.x).toBeLessThan(CARD.x + CARD.w + 20)
      const work = spotFor('hammering', CARD)
      expect(work.floor).toBe('card')
      expect(work.x).toBeGreaterThan(CARD.x + 20)
      expect(work.x).toBeLessThan(CARD.x + CARD.w - 20)
    })
  })

  describe('floorY', () => {
    it('da cadeira até o trabalho leva no máximo 2,5 s (o Claude troca de ferramenta rápido)', () => {
      const total = pathTo(spotFor('idle', CARD), spotFor('reading', CARD), CARD).reduce((ms, s) => ms + s.ms, 0)
      expect(total).toBeLessThanOrEqual(2_500)
    })
    it('card = borda de cima do card; chão = base da janela', () => {
      expect(floorY('card', CARD)).toBe(CARD.y)
      expect(floorY('ground', CARD)).toBe(WIN.h)
    })
  })

  describe('pathTo', () => {
    it('sem caminho quando já está no lugar', () => {
      expect(pathTo({ x: 200, floor: 'card' }, { x: 200, floor: 'card' }, CARD)).toEqual([])
    })

    it('mesmo chão: uma caminhada', () => {
      const segs = pathTo({ x: 150, floor: 'card' }, { x: 250, floor: 'card' }, CARD)
      expect(segs).toHaveLength(1)
      expect(segs[0].hop).toBe(false)
      expect(segs[0].from).toEqual({ x: 150, y: CARD.y })
      expect(segs[0].to).toEqual({ x: 250, y: CARD.y })
    })

    it('do chão para o card: anda até a beirada, pula e anda até o destino', () => {
      const segs = pathTo(spotFor('idle', CARD), { x: 150, floor: 'card' }, CARD)
      expect(segs.map((s) => s.hop)).toEqual([false, true, false])
      expect(segs[1].from.y).toBe(WIN.h)
      expect(segs[1].to.y).toBe(CARD.y)
      expect(segs[2].to).toEqual({ x: 150, y: CARD.y })
      expect(segs.at(-1)!.end).toEqual({ x: 150, floor: 'card' })
      for (const s of segs) expect(s.ms).toBeGreaterThan(0)
    })

    it('omite caminhadas de comprimento zero', () => {
      const segs = pathTo(
        { x: CARD.x + CARD.w - 16, floor: 'card' },
        { x: CARD.x + CARD.w + 14, floor: 'ground' },
        CARD
      )
      expect(segs.map((s) => s.hop)).toEqual([true])
    })
  })

  describe('pointAt', () => {
    const idle = spotFor('idle', CARD)
    const work = spotFor('hammering', CARD)

    it('no pulo, os pés nunca entram no retângulo do card', () => {
      for (const [a, b] of [[idle, work], [work, idle]] as const) {
        const hop = pathTo(a, b, CARD).find((s) => s.hop)!
        for (let i = 0; i <= 100; i++) {
          const { x, y } = pointAt(hop, i / 100)
          const inside = x > CARD.x && x < CARD.x + CARD.w && y > CARD.y + 0.5
          expect(inside, `p=${i / 100} x=${x} y=${y}`).toBe(false)
        }
      }
    })
    it('termina exatamente no destino', () => {
      const hop = pathTo(idle, work, CARD).find((s) => s.hop)!
      const end = pointAt(hop, 1)
      expect(end.x).toBeCloseTo(hop.to.x)
      expect(end.y).toBeCloseTo(hop.to.y)
    })
  })
})
