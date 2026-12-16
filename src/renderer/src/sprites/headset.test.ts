import { beforeAll, describe, expect, it, vi } from 'vitest'
import { TINTS } from './draw'
import { drawHeadset, gearFor, gearPose, headsetPixels } from './headset'
import { ANIMATIONS } from './index'
import { ART, type Animation } from './types'

/** Canvas de mentira: guarda a cor de cada pixel pintado (os testes rodam sem DOM). */
class PixelCtx {
  fillStyle = ''
  readonly px = new Map<string, string>()
  fillRect(x: number, y: number): void {
    this.px.set(`${x},${y}`, this.fillStyle)
  }
  drawImage(src: { ctx: PixelCtx }): void {
    for (const [k, c] of src.ctx.px) this.px.set(k, c)
  }
}

beforeAll(() => {
  vi.stubGlobal('document', {
    createElement: () => {
      const ctx = new PixelCtx()
      return { width: 0, height: 0, ctx, getContext: () => ctx }
    }
  })
})

/** Cor de cada pixel do quadro (sem chave = transparente); com `headset`, já com ele por cima, como no Buddy. */
function pixels(anim: Animation, frame: number, headset = false): Map<string, string> {
  const ctx = new PixelCtx()
  const c = ctx as unknown as CanvasRenderingContext2D
  anim.draw(c, frame)
  if (headset) drawHeadset(c, anim.head!(frame)!, 'on', (x, y) => anim.covers?.(frame, x, y) ?? false)
  return ctx.px
}

const BODY = new Set<string>(TINTS[0])
const frames = Object.entries(ANIMATIONS).flatMap(([name, anim]) =>
  Array.from({ length: anim.frameCount }, (_, frame) => [name, frame, anim] as const)
)

describe('headset em todas as animações', () => {
  it.each(frames)('%s, quadro %i: fica dentro do quadro 32×32', (_name, frame, anim) => {
    const head = anim.head!(frame)!
    for (const p of headsetPixels(head)) {
      expect(p.x, `x de ${p.part}`).toBeGreaterThanOrEqual(0)
      expect(p.x, `x de ${p.part}`).toBeLessThan(ART)
      expect(p.y, `y de ${p.part}`).toBeGreaterThanOrEqual(0)
      expect(p.y, `y de ${p.part}`).toBeLessThan(ART)
    }
  })

  it.each(frames)('%s, quadro %i: a haste passa por trás dos objetos e o microfone fica no rosto', (_name, frame, anim) => {
    const head = anim.head!(frame)!
    const bare = pixels(anim, frame)
    const worn = pixels(anim, frame, true)
    let visible = 0
    for (const p of headsetPixels(head)) {
      if (p.part === 'set') continue
      const key = `${p.x},${p.y}`
      const under = bare.get(key)
      const prop = under !== undefined && !BODY.has(under)
      // Sobre um objeto (livro, notebook, caixa), o objeto continua por cima: a haste passa por trás.
      if (prop) expect(worn.get(key), `haste por cima de um objeto em ${key}`).toBe(under)
      // Fora dos objetos, o microfone fica sobre o rosto, nunca solto no ar.
      else if (p.part === 'mic') expect(under, `microfone no ar em ${key}`).toBeDefined()
      if (!prop) visible++
    }
    // Sem nenhum pixel da haste à vista, o headset viraria um fone comum. No typing só a ponta aparece: a boca está
    // atrás da tampa do notebook.
    expect(visible, 'nenhum pixel da haste aparece').toBeGreaterThanOrEqual(1)
  })
})

describe('headsetPixels', () => {
  it('o microfone fica ao lado da boca: mesma linha, colado à esquerda', () => {
    const mic = headsetPixels({ x: 8, y: 18 }).filter((p) => p.part === 'mic')
    expect(mic.map((p) => p.y)).toEqual([27, 27])
    expect(Math.max(...mic.map((p) => p.x))).toBe(8 + 6)
  })
  it('sobe junto ao pôr e tirar, e some em "off"', () => {
    const on = headsetPixels({ x: 8, y: 18 }, 'on')
    const high = headsetPixels({ x: 8, y: 18 }, 'high')
    expect(high.map((p) => p.y + 4)).toEqual(on.map((p) => p.y))
    expect(headsetPixels({ x: 8, y: 18 }, 'off')).toEqual([])
  })
})

describe('gearFor', () => {
  it('reunião = headset, música = fone, nada = nada', () => {
    expect(gearFor('meeting')).toBe('headset')
    expect(gearFor('music')).toBe('phones')
    expect(gearFor('none')).toBeNull()
  })
})

describe('gearPose', () => {
  it('pôr: desce em 2 quadros', () => {
    expect(gearPose(null, 'headset', 0, 0)).toEqual({ gear: 'headset', pose: 'high' })
    expect(gearPose(null, 'headset', 0, 300)).toEqual({ gear: 'headset', pose: 'low' })
    expect(gearPose(null, 'headset', 0, 500)).toEqual({ gear: 'headset', pose: 'on' })
  })
  it('tirar: sobe em 2 quadros e some', () => {
    expect(gearPose('headset', null, 0, 0)).toEqual({ gear: 'headset', pose: 'low' })
    expect(gearPose('headset', null, 0, 300)).toEqual({ gear: 'headset', pose: 'high' })
    expect(gearPose('headset', null, 0, 500)).toEqual({ gear: null, pose: 'off' })
  })
  it('trocar o fone pelo headset: o fone sai inteiro antes de o headset descer', () => {
    const seen = [0, 300, 500, 800, 1000].map((t) => gearPose('phones', 'headset', 0, t))
    expect(seen).toEqual([
      { gear: 'phones', pose: 'low' },
      { gear: 'phones', pose: 'high' },
      { gear: 'headset', pose: 'high' },
      { gear: 'headset', pose: 'low' },
      { gear: 'headset', pose: 'on' }
    ])
  })
  it('sem troca registrada (abriu no meio da reunião), já está na pose final', () => {
    expect(gearPose('phones', 'headset', -Infinity, 0)).toEqual({ gear: 'headset', pose: 'on' })
    expect(gearPose('headset', null, -Infinity, 0)).toEqual({ gear: null, pose: 'off' })
    expect(gearPose('headset', 'headset', 0, 0)).toEqual({ gear: 'headset', pose: 'on' })
  })
})
