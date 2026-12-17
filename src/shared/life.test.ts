import { describe, expect, it } from 'vitest'
import { beerTime, DEFAULT_LIFE, headlampHour, parseLife, partyDay, restAnim } from './life'

describe('parseLife', () => {
  it('aceita o padrão', () => {
    expect(parseLife(DEFAULT_LIFE)).toEqual(DEFAULT_LIFE)
  })
  it.each([
    ['cerveja fora de 0–1439', { ...DEFAULT_LIFE, beerAt: 1440 }],
    ['cerveja quebrada', { ...DEFAULT_LIFE, beerAt: 12.5 }],
    ['campo que não é booleano', { ...DEFAULT_LIFE, nap: 1 }],
    ['campo faltando', { ...DEFAULT_LIFE, poke: undefined }],
    ['lista', []],
    ['nulo', null]
  ])('recusa %s', (_why, raw) => {
    expect(parseLife(raw)).toBeNull()
  })
  it('ignora campos a mais', () => {
    expect(parseLife({ ...DEFAULT_LIFE, extra: true })).toEqual(DEFAULT_LIFE)
  })
})

describe('restAnim', () => {
  it('antes de beerAt, videogame na cadeira e na beirada', () => {
    expect(restAnim('idle', 779, DEFAULT_LIFE)).toBe('gaming')
    expect(restAnim('perched', 600, DEFAULT_LIFE)).toBe('perchedGaming')
  })
  it('a partir de beerAt, cerveja', () => {
    expect(restAnim('idle', 780, DEFAULT_LIFE)).toBe('idle')
    expect(restAnim('perched', 1000, DEFAULT_LIFE)).toBe('perched')
  })
  it('videogame desligado: cerveja o dia todo', () => {
    const life = { ...DEFAULT_LIFE, games: false }
    expect(restAnim('idle', 480, life)).toBe('idle')
    expect(beerTime(0, life)).toBe(true)
  })
  it('outras animações passam direto', () => {
    expect(restAnim('typing', 480, DEFAULT_LIFE)).toBe('typing')
  })
})

describe('sexta-feira e lanterna', () => {
  it('chapéu de festa só na sexta (e com a opção ligada)', () => {
    expect(partyDay(5, DEFAULT_LIFE)).toBe(true)
    expect(partyDay(4, DEFAULT_LIFE)).toBe(false)
    expect(partyDay(5, { ...DEFAULT_LIFE, fridayHat: false })).toBe(false)
  })
  it('lanterna depois das 19h e antes das 6h', () => {
    expect(headlampHour(19 * 60)).toBe(true)
    expect(headlampHour(18 * 60 + 59)).toBe(false)
    expect(headlampHour(5 * 60 + 59)).toBe(true)
    expect(headlampHour(6 * 60)).toBe(false)
  })
})
