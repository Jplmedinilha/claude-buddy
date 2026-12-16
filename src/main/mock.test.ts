import { describe, expect, it } from 'vitest'
import { BUDDY_STATES } from '../shared/types'
import { CYCLE } from './mock'

describe('ciclo do dev:mock', () => {
  it('passa por todos os estados, começando e voltando ao idle', () => {
    expect(new Set(CYCLE.map(([s]) => s))).toEqual(new Set(BUDDY_STATES))
    expect(CYCLE[0][0]).toBe('idle')
    expect(CYCLE.every(([, ms]) => ms > 0)).toBe(true)
  })
})
