import { describe, expect, it } from 'vitest'
import { cardFor, WIN, WORKDAY_BAR_H } from './layout'

describe('cardFor', () => {
  it.each([false, true])('com a barra do expediente, cresce para cima e fica preso embaixo (compacto: %s)', (compact) => {
    const base = cardFor(compact)
    const tall = cardFor(compact, true)
    expect(tall.h).toBe(base.h + WORKDAY_BAR_H)
    expect(tall.y + tall.h).toBe(WIN.h)
    expect([tall.x, tall.w]).toEqual([base.x, base.w])
  })

  it('sempre o mesmo objeto para o mesmo modo (o Buddy compara por identidade e, se mudar, reposiciona todo mundo)', () => {
    for (const compact of [false, true]) for (const bar of [false, true]) expect(cardFor(compact, bar)).toBe(cardFor(compact, bar))
  })
})
