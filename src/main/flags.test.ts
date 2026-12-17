import { describe, expect, it } from 'vitest'
import { FLAG_SIZE, flagBitmap } from './flags'

/** A cor [r, g, b, a] de um pixel do bitmap BGRA. */
const px = (buf: Buffer, x: number, y: number): number[] => {
  const i = (y * FLAG_SIZE + x) * 4
  return [buf[i + 2], buf[i + 1], buf[i], buf[i + 3]]
}

describe('flagBitmap', () => {
  it.each(['pt', 'en'] as const)('%s: bitmap quadrado, bandeira opaca no meio e transparente em volta', (lang) => {
    const buf = flagBitmap(lang)
    expect(buf.length).toBe(FLAG_SIZE * FLAG_SIZE * 4)
    expect(px(buf, 0, 0)[3]).toBe(0)
    expect(px(buf, 16, 16)[3]).toBe(255)
  })

  it('Brasil: verde na beirada, amarelo no losango e azul no círculo', () => {
    const buf = flagBitmap('pt')
    expect(px(buf, 3, 8)).toEqual([0, 151, 57, 255])
    expect(px(buf, 8, 16)).toEqual([254, 221, 0, 255])
    expect(px(buf, 16, 16)).toEqual([1, 33, 105, 255])
  })

  it('Estados Unidos: azul no canto de cima à esquerda e listras vermelhas e brancas', () => {
    const buf = flagBitmap('en')
    expect(px(buf, 4, 8)).toEqual([60, 59, 110, 255])
    const stripes = new Set(Array.from({ length: 18 }, (_, i) => px(buf, 26, 7 + i).join()))
    expect(stripes).toEqual(new Set(['178,34,52,255', '255,255,255,255']))
  })
})
