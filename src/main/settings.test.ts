import { beforeEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_FESTIVE } from '../shared/festive'

const disk = vi.hoisted(() => ({ text: '' }))
vi.mock('electron', () => ({ app: { getPath: () => 'C:/dados' } }))
vi.mock('node:fs', () => ({ readFileSync: () => disk.text, writeFileSync: () => undefined }))

import { loadSettings } from './settings'

describe('loadSettings: roupas festivas', () => {
  beforeEach(() => {
    disk.text = ''
  })

  it('quem atualiza da 0.9.0 (sem festive) fica com a roupa ligada e as outras preferências intactas', () => {
    const life = { games: true, beerAt: 780, fridayHat: true, sweat: true, resetParty: true, nap: false, stretch: true, poke: true }
    disk.text = JSON.stringify({ theme: 'light', life })
    const s = loadSettings()
    expect(s.festive).toEqual({ enabled: true, off: [], dates: {} })
    expect(s.theme).toBe('light')
    expect(s.life.nap).toBe(false)
  })

  it('festive quebrado vira o padrão; entrada ruim só tira a própria festa', () => {
    disk.text = JSON.stringify({ festive: 'sim' })
    expect(loadSettings().festive).toEqual(DEFAULT_FESTIVE)
    disk.text = JSON.stringify({
      festive: {
        enabled: false,
        off: ['easter', 'nope'],
        dates: { christmas: { start: '12-05', end: '12-24' }, halloween: { start: 'x', end: 'y' } }
      }
    })
    expect(loadSettings().festive).toEqual({
      enabled: false,
      off: ['easter'],
      dates: { christmas: { start: '12-05', end: '12-24' } }
    })
  })
})
