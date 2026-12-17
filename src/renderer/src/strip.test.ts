import { describe, expect, it } from 'vitest'
import { pillRight, ROOF_ART, slotX, stripLayout, type StripLayout } from '../../shared/taskbar'
import { BUDDY_STATES, type BuddyState, type CrewMember } from '../../shared/types'
import { ART } from './sprites/types'
import { StripStage, type Home, type Side } from './strip'
import { STRETCH_AFTER_MS, WORKER_CHEER_MS } from './stage'
import { SHOW_MS } from '../../shared/workday'
import { STRETCH_MS } from './sprites/stretching'

/** Sorteio com semente (mulberry32): o mesmo teste sempre faz as mesmas escolhas. */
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

const crew = (...states: (BuddyState | null)[]): CrewMember[] =>
  states.flatMap((state, slot) => (state === null ? [] : [{ slot, state }]))

const LAYOUTS: [string, StripLayout][] = [
  ['100%', stripLayout(48, 1, true)],
  ['150%', stripLayout(48, 1.5, true)],
  ['125%, barra em cima', stripLayout(40, 1.25, true, false)]
]

function stageWith(layout: StripLayout, states: (BuddyState | null)[], rng: () => number = () => 0): StripStage {
  const s = new StripStage({ rng })
  s.setLayout(layout)
  s.setCrew(crew(...states), 0)
  return s
}

/** Os lugares de cada lado ficam juntos a partir da pílula (0, 1, 2) e ninguém divide lugar. */
function expectCompact(s: StripStage): void {
  const homes = [...s.homes().values()]
  for (const side of ['left', 'right'] as Side[]) {
    const idx = homes.filter((h) => h.side === side).map((h) => h.i).sort()
    expect(idx).toEqual(idx.map((_, n) => n))
  }
}

/** Todo quadro fica dentro da janela (o que é transparente pode sair por cima) e quem descansa está no lugar dele. */
function expectInside(s: StripStage, l: StripLayout, slots: number[], t: number): void {
  const u = l.unit / l.scale
  for (const slot of slots) {
    const p = s.pose(slot, t)!
    expect(p.x).toBeGreaterThanOrEqual(-1e-9)
    expect(p.x + l.slot).toBeLessThanOrEqual(l.width + 1e-9)
    // O corpo (e o fone) nunca passa do topo da janela.
    expect(p.y + (ART - ROOF_ART) * u).toBeGreaterThanOrEqual(-1e-9)
    expect(p.y + l.slot).toBeLessThanOrEqual(l.lift + l.height + 1e-9)
  }
}

const restX = (l: StripLayout, h: Home): number => slotX(l, h.i, h.side === 'right')

describe('StripStage: lugares', () => {
  it('ao abrir, cada um no seu lugar do lado esquerdo, na ordem, sem andar', () => {
    const l = LAYOUTS[0][1]
    const s = stageWith(l, ['typing', 'idle', 'reading'])
    for (let slot = 0; slot < 3; slot++) {
      expect(s.pose(slot, 0)).toEqual({ x: slotX(l, slot), y: l.slotTop, anim: crew('typing', 'idle', 'reading')[slot].state, flip: false, chair: slot === 1 })
    }
  })

  it('parado: na cadeira de praia; trabalhando: a animação do estado', () => {
    const l = LAYOUTS[0][1]
    const s = stageWith(l, ['idle'])
    expect(s.pose(0, 0)).toMatchObject({ anim: 'idle', chair: true })
    s.setCrew(crew('hammering'), 1)
    expect(s.pose(0, 1)).toMatchObject({ anim: 'hammering', chair: false })
  })

  it('quem sai abre espaço: os de fora andam um lugar para dentro', () => {
    const l = LAYOUTS[0][1]
    const s = stageWith(l, ['idle', 'typing', 'reading'])
    s.setCrew(crew(null, 'typing', 'reading'), 1000)
    expect(s.homes()).toEqual(
      new Map([
        [1, { side: 'left', i: 0 }],
        [2, { side: 'left', i: 1 }]
      ])
    )
    expect(s.trip(1)).toBe('shift')
    // No fim da caminhada, cada um está no lugar novo.
    expect(s.pose(1, 1000 + 60_000)!.x).toBe(slotX(l, 0))
  })

  it('sem boneco na faixa (barra pequena ou escondido), não há pose', () => {
    const s = stageWith(stripLayout(48, 1, false), ['idle'])
    expect(s.pose(0, 0)).toBeNull()
  })
})

describe('StripStage: passeios', () => {
  it.each(LAYOUTS)('%s: sozinho, de vez em quando ele passeia e troca de lado', (_, l) => {
    const s = stageWith(l, ['idle'], seeded(1))
    const sides = new Set<Side>()
    let moved = false
    for (let t = 0; t < 900_000; t += 250) {
      s.tick(t)
      if (s.trip(0)) moved = true
      sides.add(s.homes().get(0)!.side)
      expectInside(s, l, [0], t)
    }
    expect(moved).toBe(true)
    expect(sides).toEqual(new Set(['left', 'right']))
  })

  it('com a barra embaixo, ele anda em cima da pílula e às vezes senta na beirada dela', () => {
    const l = LAYOUTS[0][1]
    const s = stageWith(l, ['idle'], seeded(2))
    let onTop = false
    let perched = false
    for (let t = 0; t < 1_800_000; t += 100) {
      s.tick(t)
      const p = s.pose(0, t)!
      const center = p.x + l.slot / 2
      if (p.anim === 'walk' && p.y + l.slot === l.pillTop && center > l.pillX && center < pillRight(l)) onTop = true
      if (p.anim === 'perched') {
        perched = true
        expect(center).toBeGreaterThan(l.pillX)
        expect(center).toBeLessThan(pillRight(l))
      }
    }
    expect(onTop).toBe(true)
    expect(perched).toBe(true)
  })

  it('com a barra em cima da tela, troca de lado pelo chão (passa na frente da pílula) e nunca sobe nela', () => {
    const l = LAYOUTS[2][1]
    const s = stageWith(l, ['idle', 'idle'], seeded(3))
    for (let t = 0; t < 900_000; t += 250) {
      s.tick(t)
      for (const slot of [0, 1]) {
        const p = s.pose(slot, t)!
        expect(p.y).toBe(l.slotTop)
        expect(p.anim).not.toBe('perched')
      }
    }
  })

  it('no fim de um passeio, ele está exatamente no lugar de descanso dele', () => {
    const l = LAYOUTS[1][1]
    const s = stageWith(l, ['idle', 'typing'], seeded(4))
    for (let t = 0; t < 900_000; t += 500) {
      s.tick(t)
      for (const [slot, home] of s.homes()) {
        if (s.trip(slot)) continue
        expect(s.pose(slot, t)).toMatchObject({ x: restX(l, home), y: l.slotTop, flip: home.side === 'right' })
      }
    }
  })

  it.each(LAYOUTS)('%s: nunca dois no mesmo lugar, em qualquer sequência de sessões (sorteio com semente)', (_, l) => {
    for (let seed = 1; seed <= 20; seed++) {
      const rng = seeded(seed)
      const s = new StripStage({ rng: seeded(seed * 7) })
      s.setLayout(l)
      let t = 0
      for (let step = 0; step < 150; step++) {
        t += 500 + Math.floor(rng() * 8_000)
        if (rng() < 0.2) {
          const states = Array.from({ length: 3 }, () =>
            rng() < 0.35 ? null : BUDDY_STATES[Math.floor(rng() * BUDDY_STATES.length)]
          )
          s.setCrew(crew(...states), t)
        }
        s.tick(t)
        expectCompact(s)
        expectInside(s, l, [...s.homes().keys()], t)
      }
    }
  })

  it('com movimento reduzido, ninguém passeia', () => {
    const l = LAYOUTS[0][1]
    const s = stageWith(l, ['idle', 'typing'], seeded(5))
    s.setMotion(false)
    for (let t = 0; t < 900_000; t += 1_000) expect(s.tick(t)).toBe(false)
    expect(s.pose(0, 900_000)).toMatchObject({ x: slotX(l, 0), y: l.slotTop })
  })
})

describe('StripStage: comemoração e alongamento', () => {
  const L = LAYOUTS[0][1]
  const anim = (s: StripStage, slot: number, t: number): string => s.pose(slot, t)!.anim

  it('a mesma tabela do card: parado o show inteiro, trabalhando só 3 s (no finale, tudo), aviso nunca', () => {
    const s = stageWith(L, ['idle', 'typing', 'waving'])
    expect(s.celebrate('medium', 0)).toBe(true)
    expect([0, 1, 2].map((i) => anim(s, i, 1_000))).toEqual(['cheering', 'cheering', 'waving'])
    expect([0, 1, 2].map((i) => anim(s, i, WORKER_CHEER_MS))).toEqual(['cheering', 'typing', 'waving'])
    expect(anim(s, 0, SHOW_MS.medium)).toBe('idle')
    s.tick(SHOW_MS.medium)
    s.celebrate('finale', SHOW_MS.medium)
    expect(anim(s, 1, SHOW_MS.medium + 30_000)).toBe('cheering')
  })

  it('pula na frente da cadeira, sem sair do lugar', () => {
    const s = stageWith(L, ['idle'])
    const before = s.pose(0, 0)!
    s.celebrate('small', 0)
    expect(s.pose(0, 100)).toEqual({ ...before, anim: 'cheering' })
  })

  it('nenhum passeio começa durante a festa', () => {
    const s = stageWith(L, ['idle', 'idle'], seeded(3))
    s.celebrate('finale', 0)
    for (let t = 0; t < SHOW_MS.finale; t += 500) {
      expect(s.tick(t)).toBe(false)
      expect([0, 1].map((i) => s.trip(i))).toEqual([null, null])
    }
  })

  it('com movimento reduzido, não comemora', () => {
    const s = stageWith(L, ['idle'])
    s.setMotion(false)
    expect(s.celebrate('finale', 0)).toBe(false)
    expect(anim(s, 0, 10)).toBe('idle')
  })

  it('alonga depois de 1 h de trabalho, na frente da cadeira, e um evento cancela', () => {
    const s = stageWith(L, ['typing'])
    s.setLife({ stretch: true, beerTime: true })
    s.setCrew(crew('idle'), STRETCH_AFTER_MS)
    expect(s.pose(0, STRETCH_AFTER_MS + 10)).toMatchObject({ anim: 'stretching', chair: true })
    expect(anim(s, 0, STRETCH_AFTER_MS + STRETCH_MS)).toBe('idle')
    const c = stageWith(L, ['typing'])
    c.setLife({ stretch: true, beerTime: true })
    c.setCrew(crew('idle'), STRETCH_AFTER_MS)
    c.setCrew(crew('reading'), STRETCH_AFTER_MS + 500)
    expect(anim(c, 0, STRETCH_AFTER_MS + 600)).toBe('reading')
  })
})
