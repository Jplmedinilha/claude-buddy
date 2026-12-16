import { describe, expect, it } from 'vitest'
import { HEADPHONES_GRACE_MS, MusicTracker, parseMediaLine } from './music'

describe('MusicTracker', () => {
  it('começa sem música', () => {
    expect(new MusicTracker().state(0)).toEqual({ playing: false, headphones: false })
  })

  it('tocando: fone na cabeça', () => {
    const m = new MusicTracker()
    m.set('playing', 1000)
    expect(m.state(1000)).toEqual({ playing: true, headphones: true })
  })

  it('pausou: para de dançar na hora e tira o fone depois de 5 s', () => {
    expect(HEADPHONES_GRACE_MS).toBe(5000)
    const m = new MusicTracker()
    m.set('playing', 0)
    m.set('paused', 5000)
    expect(m.state(5000)).toEqual({ playing: false, headphones: true })
    expect(m.state(5000 + HEADPHONES_GRACE_MS - 1).headphones).toBe(true)
    expect(m.state(5000 + HEADPHONES_GRACE_MS).headphones).toBe(false)
  })

  it('voltou a tocar dentro dos 5 s: o fone nem sai', () => {
    const m = new MusicTracker()
    m.set('playing', 0)
    m.set('paused', 1000)
    m.set('playing', 4000)
    expect(m.state(4000)).toEqual({ playing: true, headphones: true })
  })

  it('Spotify fechado conta como pausa', () => {
    const m = new MusicTracker()
    m.set('playing', 0)
    m.set('none', 2000)
    expect(m.state(2000)).toEqual({ playing: false, headphones: true })
    expect(m.state(2000 + HEADPHONES_GRACE_MS).headphones).toBe(false)
  })

  it('pausado desde o início não põe fone', () => {
    const m = new MusicTracker()
    m.set('paused', 0)
    expect(m.state(0)).toEqual({ playing: false, headphones: false })
  })

  it('reset (integração desligada) tira tudo na hora', () => {
    const m = new MusicTracker()
    m.set('playing', 0)
    m.reset()
    expect(m.state(0)).toEqual({ playing: false, headphones: false })
  })
})

describe('parseMediaLine', () => {
  it('aceita os três status, com espaços e CRLF', () => {
    expect(parseMediaLine('playing')).toBe('playing')
    expect(parseMediaLine(' paused\r')).toBe('paused')
    expect(parseMediaLine('none\r\n')).toBe('none')
  })

  it('ignora qualquer outra coisa', () => {
    for (const line of ['', 'Playing', 'erro: algo', 'playing now', '{"a":1}']) {
      expect(parseMediaLine(line)).toBeNull()
    }
  })
})
