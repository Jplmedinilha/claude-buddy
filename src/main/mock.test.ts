import { describe, expect, it } from 'vitest'
import { BUDDY_STATES, MAX_BUDDIES } from '../shared/types'
import { CYCLE, cycleAt, MEETING_CYCLE, mockCrew, mockMeeting, MUSIC_TOGGLE_MS } from './mock'

describe('ciclo do dev:mock', () => {
  it('passa por todos os estados, começando e voltando ao idle', () => {
    expect(new Set(CYCLE.map(([s]) => s))).toEqual(new Set(BUDDY_STATES))
    expect(CYCLE[0][0]).toBe('idle')
    expect(CYCLE.every(([, ms]) => ms > 0)).toBe(true)
  })

  it('cycleAt anda pelo ciclo e recomeça', () => {
    const total = CYCLE.reduce((sum, [, ms]) => sum + ms, 0)
    expect(cycleAt(CYCLE, 0)).toBe('idle')
    expect(cycleAt(CYCLE, CYCLE[0][1])).toBe(CYCLE[1][0])
    expect(cycleAt(CYCLE, total)).toBe('idle')
  })

  it('mostra 1, 2 e 3 bonecos ao longo do tempo, sempre em ordem de slot', () => {
    const sizes = new Set<number>()
    for (let t = 0; t < 300_000; t += 1_000) {
      const crew = mockCrew(t)
      sizes.add(crew.length)
      expect(crew.map((m) => m.slot)).toEqual([...crew.map((m) => m.slot)].sort())
    }
    expect([...sizes].sort()).toEqual([1, 2, MAX_BUDDIES])
  })
})

describe('reunião do dev:mock', () => {
  const total = MEETING_CYCLE.reduce((sum, [, ms]) => sum + ms, 0)

  it('passa por sem reunião → microfone → microfone e câmera → fim, e recomeça', () => {
    const phases: string[] = []
    for (let t = 0; t < total; t += 500) {
      const r = mockMeeting(t)
      const name = r.cam ? 'câmera' : r.mic ? 'microfone' : 'fora'
      if (phases.at(-1) !== name) phases.push(name)
    }
    expect(phases).toEqual(['fora', 'microfone', 'câmera', 'fora'])
    expect(mockMeeting(total)).toEqual(mockMeeting(0))
  })

  it('não anda junto com a música: cada volta mostra outra combinação', () => {
    expect(total % (2 * MUSIC_TOGGLE_MS)).not.toBe(0)
  })
})
