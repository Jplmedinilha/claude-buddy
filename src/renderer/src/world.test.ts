import { describe, expect, it } from 'vitest'
import { cardFor, WIN } from '../../shared/layout'
import { floorY, LEFT_RESERVE, pathTo, placesFor, pointAt } from './world'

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
})

describe.each([
  ['normal', cardFor(false)],
  ['compacto', cardFor(true)]
])('card %s', (_mode, CARD) => {
  const places = placesFor(CARD)
  const { chair, chair2, perch } = places.rest

  describe('placesFor', () => {
    it('cadeira no chão, encostada no canto direito do card; a segunda do outro lado do cooler, dentro da janela', () => {
      expect(chair.floor).toBe('ground')
      expect(chair.x).toBeGreaterThan(CARD.x + CARD.w + 5)
      expect(chair.x).toBeLessThan(CARD.x + CARD.w + 20)
      expect(chair2.floor).toBe('ground')
      expect(chair2.x - chair.x).toBeGreaterThanOrEqual(84)
      expect(chair2.x + 30).toBeLessThanOrEqual(WIN.w)
    })

    it('a beirada fica em cima do card, depois do canto da webcam', () => {
      expect(perch.floor).toBe('card')
      expect(perch.x - 18).toBeGreaterThanOrEqual(CARD.x + LEFT_RESERVE)
    })

    it('o primeiro ponto de trabalho fica em cima do card, perto das cadeiras; nenhum entra no canto da webcam', () => {
      expect(places.work[0].floor).toBe('card')
      for (const w of places.work.filter((s) => s.floor === 'card')) {
        expect(w.x - 27).toBeGreaterThanOrEqual(CARD.x + LEFT_RESERVE)
        expect(w.x).toBeLessThan(CARD.x + CARD.w - 20)
      }
      const onCard = places.work.filter((s) => s.floor === 'card').map((s) => s.x)
      expect(onCard).toEqual([...onCard].sort((a, b) => b - a))
    })

    it('da cadeira até o trabalho leva no máximo 2,5 s (o Claude troca de ferramenta rápido)', () => {
      const total = pathTo(chair, places.work[0], CARD).reduce((ms, s) => ms + s.ms, 0)
      expect(total).toBeLessThanOrEqual(2_500)
    })

    it('a saída fica fora da janela, no chão', () => {
      expect(places.exit.floor).toBe('ground')
      expect(places.exit.x).toBeGreaterThan(WIN.w)
    })
  })

  describe('floorY', () => {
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
      const segs = pathTo(chair2, { x: 150, floor: 'card' }, CARD)
      expect(segs.map((s) => s.hop)).toEqual([false, true, false])
      expect(segs[1].from.y).toBe(WIN.h)
      expect(segs[1].to.y).toBe(CARD.y)
      expect(segs[2].to).toEqual({ x: 150, y: CARD.y })
      expect(segs.at(-1)!.end).toEqual({ x: 150, floor: 'card' })
      for (const s of segs) expect(s.ms).toBeGreaterThan(0)
    })

    it('nenhum caminho passa pelo canto da webcam', () => {
      const spots = [...places.work, ...Object.values(places.rest), ...places.meet, places.exit]
      for (const a of spots) {
        for (const b of spots) {
          for (const s of pathTo(a, b, CARD)) {
            if (s.end.floor !== 'card' || s.hop) continue
            expect(Math.min(s.from.x, s.to.x) - 18).toBeGreaterThanOrEqual(CARD.x + LEFT_RESERVE)
          }
        }
      }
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
    const work = places.work[0]

    it('no pulo, os pés nunca entram no retângulo do card', () => {
      for (const [a, b] of [[chair, work], [work, chair], [chair2, perch]] as const) {
        const hop = pathTo(a, b, CARD).find((s) => s.hop)!
        for (let i = 0; i <= 100; i++) {
          const { x, y } = pointAt(hop, i / 100)
          const inside = x > CARD.x && x < CARD.x + CARD.w && y > CARD.y + 0.5
          expect(inside, `p=${i / 100} x=${x} y=${y}`).toBe(false)
        }
      }
    })
    it('termina exatamente no destino', () => {
      const hop = pathTo(chair, work, CARD).find((s) => s.hop)!
      const end = pointAt(hop, 1)
      expect(end.x).toBeCloseTo(hop.to.x)
      expect(end.y).toBeCloseTo(hop.to.y)
    })
  })
})
