import { afterEach, describe, expect, it, vi } from 'vitest'
import { boundsOf, colorOf, colorOfKey, compose, fromMatrices, TINTS } from './draw'
import { standing, STAND_ORIGIN } from './parts'
import type { FlightAnim } from '../../../shared/flight'
import { BUDDY_LIMIT } from '../../../shared/prefs'
import { BUDDY_STATES } from '../../../shared/types'
import { ANIMATIONS, poseAt, TRANSITIONS } from './index'
import { ART } from './types'

describe('compose', () => {
  it('empilha camadas, ignora transparência e corta o que sai do frame', () => {
    const f = compose({ px: ['oo'], x: 0, y: 0 }, { px: ['.k'], x: 0, y: 0 }, { px: ['w'], x: ART, y: 0 })
    expect(f).toHaveLength(ART)
    expect(f[0]).toHaveLength(ART)
    expect(f[0][0]).toBe(1) // 'o' continua: '.' não apaga
    expect(f[0][1]).toBe(5) // 'k' por cima
    expect(f[0].slice(2).every((v) => v === 0)).toBe(true)
  })
  it('recusa cor desconhecida', () => {
    expect(() => compose({ px: ['z'], x: 0, y: 0 })).toThrow(/desconhecida/)
  })
})

describe('animações', () => {
  const loops = Object.entries(ANIMATIONS).filter(([name]) => !(TRANSITIONS as readonly string[]).includes(name))

  it.each(loops)('%s tem de 4 a 8 frames e origem dentro do frame', (_name, anim) => {
    expect(anim.frameCount).toBeGreaterThanOrEqual(4)
    expect(anim.frameCount).toBeLessThanOrEqual(8)
    expect(anim.fps).toBeGreaterThan(0)
    expect(anim.originX).toBeGreaterThan(0)
    expect(anim.originX).toBeLessThan(ART)
  })
  it.each(TRANSITIONS)('a transição %s tem 1 ou 2 frames e a mesma origem do idle', (name) => {
    expect(ANIMATIONS[name].frameCount).toBeGreaterThanOrEqual(1)
    expect(ANIMATIONS[name].frameCount).toBeLessThanOrEqual(2)
    expect(ANIMATIONS[name].originX).toBe(ANIMATIONS.idle.originX)
  })
  it.each(BUDDY_STATES)('o estado %s tem desenho próprio', (state) => {
    const others = BUDDY_STATES.filter((s) => s !== state).map((s) => ANIMATIONS[s])
    expect(others).not.toContain(ANIMATIONS[state])
  })
})

describe('cabeça (para o fone)', () => {
  it('acha o canto do corpo pela fita do chapéu', () => {
    const a = fromMatrices({ fps: 1, originX: 16, frames: [compose(...standing()), compose(...standing(2, -1))] })
    expect(a.head?.(0)).toEqual({ x: 8, y: 18 })
    expect(a.head?.(1)).toEqual({ x: 10, y: 17 })
  })
  it('sem chapéu no quadro, não há cabeça', () => {
    const a = fromMatrices({ fps: 1, originX: 16, frames: [compose({ px: ['HHH'], x: 0, y: 0 })] })
    expect(a.head?.(0)).toBeNull()
  })
  it.each(Object.entries(ANIMATIONS))('%s tem cabeça em todos os quadros (o fone não pisca)', (_name, anim) => {
    for (let i = 0; i < anim.frameCount; i++) expect(anim.head?.(i)).toBeTruthy()
  })
})

describe('cadeira de praia fixa', () => {
  it('fica alinhada com o bonequinho sentado (mesma origem) e é um quadro só', async () => {
    const { beachChair, idle } = await import('./idle')
    expect(beachChair.frameCount).toBe(1)
    expect(beachChair.originX).toBe(idle.originX)
  })
  it('o cooler fica à direita da cadeira, e pegar a cerveja usa a mesma origem do idle', async () => {
    const { cooler, COOLER_COL, grab, idle } = await import('./idle')
    expect(cooler.frameCount).toBe(1)
    expect(cooler.originX).toBe(idle.originX - COOLER_COL)
    expect(grab.originX).toBe(idle.originX)
  })
})

describe('poseAt', () => {
  const { grab, idle, walk } = ANIMATIONS
  const grabMs = (grab.frameCount / grab.fps) * 1000

  it('no idle, primeiro pega a cerveja (uma vez só) e depois entra no loop', () => {
    expect(poseAt('idle', 0)).toEqual({ name: 'grab', frame: 0 })
    expect(poseAt('idle', grabMs - 1)).toEqual({ name: 'grab', frame: grab.frameCount - 1 })
    expect(poseAt('idle', grabMs)).toEqual({ name: 'idle', frame: 0 })
    expect(poseAt('idle', grabMs + 1000 / idle.fps)).toEqual({ name: 'idle', frame: 1 })
    expect(poseAt('idle', grabMs + (idle.frameCount * 1000) / idle.fps)).toEqual({ name: 'idle', frame: 0 })
  })
  it('sem entrada, faz o loop direto', () => {
    expect(poseAt('walk', 0)).toEqual({ name: 'walk', frame: 0 })
    expect(poseAt('walk', (walk.frameCount * 1000) / walk.fps)).toEqual({ name: 'walk', frame: 0 })
  })
})

describe('cor de cada boneco', () => {
  /** Matiz (0–360°) de uma cor #RRGGBB. */
  const hue = (hex: string): number => {
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    const max = Math.max(r, g, b)
    const d = max - Math.min(r, g, b)
    const h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4
    return (h * 60 + 360) % 360
  }

  it(`uma cor por boneco (${BUDDY_LIMIT}), todas laranja e diferentes entre si`, () => {
    expect(TINTS).toHaveLength(BUDDY_LIMIT)
    for (const [body, shade] of TINTS) {
      expect(hue(body)).toBeGreaterThanOrEqual(8)
      expect(hue(body)).toBeLessThanOrEqual(40)
      expect(hue(shade)).toBeGreaterThanOrEqual(8)
      expect(hue(shade)).toBeLessThanOrEqual(40)
    }
    expect(new Set(TINTS.map(([body]) => body)).size).toBe(BUDDY_LIMIT)
  })
  it('só o corpo (o, O) muda; chapéu, óculos e objetos ficam iguais', () => {
    expect(colorOf(1, 0)).not.toBe(colorOf(1, 1))
    expect(colorOf(2, 0)).not.toBe(colorOf(2, 2))
    for (let idx = 3; idx < 20; idx++) expect(colorOf(idx, 2)).toBe(colorOf(idx, 0))
  })
})

describe('espaço ocupado (bounds)', () => {
  it('primeira e última coluna com pixel, relativas à origem', () => {
    expect(boundsOf([compose({ px: ['o..o'], x: 10, y: 0 })], 12)).toEqual({ left: -2, right: 2 })
  })
  it.each(Object.entries(ANIMATIONS))('%s cabe no frame', (_name, anim) => {
    expect(anim.bounds!.left).toBeGreaterThanOrEqual(-anim.originX)
    expect(anim.bounds!.right).toBeLessThanOrEqual(ART - anim.originX)
  })
})

describe('sentado na beirada do card', () => {
  it('o chão fica no assento: as pernas passam da borda e ficam penduradas', async () => {
    const { perched } = await import('./perched')
    expect(perched.baseY).toBeLessThan(ART)
    expect(perched.baseY).toBeGreaterThan(ART - 6)
  })
})

describe('jogado pela tela', () => {
  /** Quantos pixels `r` tem cada quadro, contados pela cor pintada. */
  const reds = (name: FlightAnim): number[] => {
    const anim = ANIMATIONS[name]
    return Array.from({ length: anim.frameCount }, (_, frame) => {
      let count = 0
      const ctx = { fillStyle: '', fillRect: () => (count += +(ctx.fillStyle === colorOfKey('r'))), drawImage: () => {} }
      vi.stubGlobal('document', { createElement: () => ({ getContext: () => ctx }) })
      anim.draw(ctx as unknown as CanvasRenderingContext2D, frame)
      return count
    })
  }
  afterEach(() => vi.unstubAllGlobals())

  it.each<FlightAnim>(['flailing', 'dizzy', 'angry', 'stomping'])('%s tem desenho, com a origem de quem está em pé', (name) => {
    expect(ANIMATIONS[name].originX).toBe(STAND_ORIGIN)
  })
  it.each<FlightAnim>(['angry', 'stomping'])('%s: rosto vermelho em todos os quadros', (name) => {
    for (const n of reds(name)) expect(n).toBeGreaterThan(0)
  })
  it('se debatendo no ar ele ainda não está bravo: nada de vermelho', () => {
    expect(reds('flailing')).toEqual([0, 0, 0, 0])
  })
})
