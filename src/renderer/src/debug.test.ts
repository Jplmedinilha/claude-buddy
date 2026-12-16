import { describe, expect, it } from 'vitest'
import { withDebug } from './debug'

describe('withDebug', () => {
  const real = [{ slot: 1, state: 'typing' as const }]

  it('sem nada forçado, mostra os bonecos de verdade', () => {
    expect(withDebug(real, { state: null, size: null })).toEqual(real)
  })
  it('forçar a quantidade completa com bonecos parados, mantendo o estado dos de verdade', () => {
    expect(withDebug(real, { state: null, size: 3 })).toEqual([
      { slot: 0, state: 'idle' },
      { slot: 1, state: 'typing' },
      { slot: 2, state: 'idle' }
    ])
  })
  it('forçar o estado vale para o primeiro boneco', () => {
    expect(withDebug(real, { state: 'dizzy', size: 2 })).toEqual([
      { slot: 0, state: 'dizzy' },
      { slot: 1, state: 'typing' }
    ])
  })
})
