import { describe, expect, it } from 'vitest'
import { cardFor } from '../../../shared/layout'
import { LEFT_RESERVE, webcamSpot } from '../world'
import { DROP_MS, dropOffset, shutterFrame, webcam } from './webcam'

describe('webcam', () => {
  it('tem os 3 quadros do obturador e a presilha passa da borda do card', () => {
    expect(webcam.frameCount).toBe(3)
    expect(webcam.baseY).toBeLessThan(32)
  })

  // Pixels CSS por pixel de arte em 100%, 125%, 150%, 175%, 200%, 225% e 250% de escala do Windows (veja `artUnit`).
  const units = [1, 1.25, 1.5, 1.75, 2, 2.25, 2.5].map((dpr) => Math.max(1, Math.round(3 * dpr)) / dpr)

  it.each([
    [false, false],
    [true, false],
    [false, true],
    [true, true]
  ])('cabe no canto reservado do card (compacto: %s, expediente: %s) em qualquer escala de tela', (compact, workday) => {
    const card = cardFor(compact, workday)
    const { x } = webcamSpot(card)
    const bounds = webcam.bounds!
    for (const unit of units) {
      expect(x + bounds.left * unit).toBeGreaterThanOrEqual(card.x)
      expect(x + bounds.right * unit, `unidade ${unit}`).toBeLessThanOrEqual(card.x + LEFT_RESERVE)
    }
  })
})

describe('shutterFrame', () => {
  it('abrir: meio aberto, depois aberto', () => {
    expect(shutterFrame(true, 0, 0)).toBe(1)
    expect(shutterFrame(true, 0, 150)).toBe(2)
  })
  it('fechar: meio aberto, depois fechado', () => {
    expect(shutterFrame(false, 0, 50)).toBe(1)
    expect(shutterFrame(false, 0, 150)).toBe(0)
  })
  it('sem troca registrada, já no quadro final', () => {
    expect(shutterFrame(true, -Infinity, 0)).toBe(2)
    expect(shutterFrame(false, -Infinity, 0)).toBe(0)
  })
})

describe('dropOffset', () => {
  const offsets = Array.from({ length: DROP_MS / 10 + 1 }, (_, i) => dropOffset(i * 10, 60))

  it('começa lá em cima, termina no lugar e nunca passa para baixo da borda', () => {
    expect(dropOffset(0, 60)).toBe(-60)
    expect(dropOffset(DROP_MS, 60)).toBe(0)
    expect(dropOffset(DROP_MS + 1000, 60)).toBe(0)
    expect(Math.max(...offsets)).toBe(0)
  })

  it('cai cada vez mais rápido (gravidade)', () => {
    const fall = offsets.slice(0, 30)
    const steps = fall.slice(1).map((y, i) => y - fall[i])
    expect(steps.at(-1)!).toBeGreaterThan(steps[1])
  })

  it('quica duas vezes, a segunda mais baixa', () => {
    const peaks: number[] = []
    let touched = false
    let peak = 0
    for (const y of offsets) {
      if (y === 0) {
        if (touched && peak < 0) peaks.push(peak)
        touched = true
        peak = 0
      } else if (touched) peak = Math.min(peak, y)
    }
    expect(peaks).toHaveLength(2)
    expect(peaks[0]).toBeLessThan(peaks[1])
  })
})
