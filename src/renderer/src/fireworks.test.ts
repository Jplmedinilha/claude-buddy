import { describe, expect, it } from 'vitest'
import { cardFor, WIN } from '../../shared/layout'
import { SHOW_LEVELS, SHOW_MS, type ShowLevel } from '../../shared/workday'
import { FIREWORK_KEYS, FireworksSim, INTENSITY, particleColor } from './fireworks'
import { PARTY_COLORS } from './sprites/party'

/** Sorteio com semente (mulberry32). */
function seeded(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const U = 3

/** Roda um show inteiro a ~60 fps e devolve a simulação e o que aconteceu em cada quadro. */
function run(level: ShowLevel, friday = false, seed = 1, card = cardFor(false)) {
  const sim = new FireworksSim({ width: WIN.w, height: WIN.h, card, unit: U, rng: seeded(seed) })
  sim.begin({ level, ms: SHOW_MS[level], friday }, 0)
  const frames: { t: number; n: number; minY: number }[] = []
  let t = 0
  while (!sim.done(t) && t < SHOW_MS[level] + 10_000) {
    t += 16
    sim.step(t)
    frames.push({ t, n: sim.particles.length, minY: Math.min(Infinity, ...sim.particles.map((p) => p.y)) })
  }
  return { sim, frames, end: t }
}

describe('fogos', () => {
  it.each(SHOW_LEVELS.flatMap((l) => [[l, false] as const, [l, true] as const]))('%s (sexta: %s): nunca passa do teto', (level, friday) => {
    const { sim, frames } = run(level, friday)
    expect(Math.max(...frames.map((f) => f.n))).toBeLessThanOrEqual(INTENSITY[level].cap)
    expect(sim.peak).toBeLessThanOrEqual(INTENSITY[level].cap)
    expect(sim.peak).toBeGreaterThan(0)
  })

  it.each(SHOW_LEVELS)('%s: o show termina pouco depois do tempo dele', (level) => {
    const { sim, end } = run(level)
    expect(sim.done(end)).toBe(true)
    expect(end).toBeGreaterThanOrEqual(SHOW_MS[level])
    expect(end).toBeLessThan(SHOW_MS[level] + 3_000)
  })

  it.each([false, true])('nada sai da janela por cima (card compacto: %s)', (compact) => {
    for (const level of SHOW_LEVELS) {
      const { frames } = run(level, false, 7, cardFor(compact, true))
      for (const f of frames) expect(f.minY).toBeGreaterThanOrEqual(0)
    }
  })

  it('mesmo sorteio, mesmo resultado', () => {
    const a = run('big', false, 42)
    const b = run('big', false, 42)
    expect(a.frames).toEqual(b.frames)
  })

  it('o finale de sexta solta mais foguetes, nas cores do chapéu', () => {
    const plain = run('finale', false, 3)
    const friday = run('finale', true, 3)
    const launched = (r: ReturnType<typeof run>): number => r.frames.reduce((s, f) => s + f.n, 0)
    expect(launched(friday)).toBeGreaterThanOrEqual(launched(plain))
    const sim = new FireworksSim({ width: WIN.w, height: WIN.h, card: cardFor(false), unit: U, rng: seeded(5) })
    sim.begin({ level: 'finale', ms: 5_000, friday: true }, 0)
    for (let t = 16; t < 3_000; t += 16) {
      sim.step(t)
      for (const p of sim.particles) expect(PARTY_COLORS).toContain(p.key)
    }
  })

  it('cores da paleta, nunca o corpo dos bonecos nem o LED da webcam; apagam em 3 níveis', () => {
    expect(FIREWORK_KEYS).not.toContain('o')
    expect(FIREWORK_KEYS).not.toContain('O')
    expect(FIREWORK_KEYS).not.toContain('r')
    const spark = { x: 0, y: 0, vx: 0, vy: 0, born: 0, life: 1_000, key: 's', rocket: false }
    const seen = new Set([0, 500, 800, 999].map((t) => particleColor(spark, t)))
    expect(seen.size).toBe(3)
  })
})
