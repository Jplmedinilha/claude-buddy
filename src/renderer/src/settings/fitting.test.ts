import { describe, expect, it } from 'vitest'
import { fittingFrame } from './fitting'

describe('fittingFrame', () => {
  const anim = { fps: 4, frameCount: 6 }

  it('anda no ritmo da animação e recomeça', () => {
    expect([0, 250, 1250, 1500].map((t) => fittingFrame(anim, t, false))).toEqual([0, 1, 5, 0])
  })

  it('com movimento reduzido, fica no primeiro quadro', () => {
    expect([0, 250, 99_999].map((t) => fittingFrame(anim, t, true))).toEqual([0, 0, 0])
  })
})
