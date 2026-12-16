import { ART, type Animation, type Frame } from './types'

/** Cada caractere dos desenhos é um índice da paleta; '.' é transparente. */
const KEYS = '.oOhHkwgGbesuUicC'
const COLORS = [
  'transparent',
  '#D97757', // o  laranja
  '#A9532F', // O  laranja escuro (sombra, boca, pés)
  '#E9C46A', // h  palha
  '#B08830', // H  fita do chapéu
  '#1A1918', // k  óculos
  '#FAF9F5', // w  branco
  '#6E6C66', // g  metal escuro
  '#A6A39A', // G  cinza claro
  '#8A5A32', // b  madeira
  '#4E9A5B', // e  vidro verde da cerveja (não some contra o laranja do corpo)
  '#F5D06B', // s  faísca / tampinha
  '#3E7CC0', // u  cooler azul
  '#2C5A8F', // U  cooler, sombra
  '#CFEAF4', // i  gelo / espuma / lente
  '#C69361', // c  papelão
  '#9C6B3F' //  C  papelão, sombra e fita
]

export interface Layer {
  px: readonly string[]
  x: number
  y: number
}

/** Empilha camadas (a última fica por cima) numa matriz ART×ART de índices da paleta. */
export function compose(...layers: Layer[]): Frame {
  const frame: Frame = Array.from({ length: ART }, () => new Array<number>(ART).fill(0))
  for (const { px, x, y } of layers) {
    px.forEach((row, r) => {
      for (let c = 0; c < row.length; c++) {
        const idx = KEYS.indexOf(row[c])
        if (idx < 0) throw new Error(`cor desconhecida '${row[c]}' no sprite`)
        const fy = y + r
        const fx = x + c
        if (idx > 0 && fy >= 0 && fy < ART && fx >= 0 && fx < ART) frame[fy][fx] = idx
      }
    })
  }
  return frame
}

/** Pinta uma camada direto no contexto, em qualquer posição (para enfeites por cima do frame). */
export function paint(ctx: CanvasRenderingContext2D, { px, x, y }: Layer): void {
  px.forEach((row, r) => {
    for (let c = 0; c < row.length; c++) {
      const idx = KEYS.indexOf(row[c])
      if (idx <= 0) continue
      ctx.fillStyle = COLORS[idx]
      ctx.fillRect(x + c, y + r, 1, 1)
    }
  })
}

const BAND = KEYS.indexOf('H')

/**
 * Acha o corpo pela fita do chapéu: 6 pixels `H` seguidos, na linha 2 do BODY, colunas 5–10.
 * É o único lugar onde essa cor aparece, então vale para qualquer pose.
 */
export function findHead(frame: Frame): { x: number; y: number } | null {
  for (let y = 0; y < frame.length; y++) {
    const x = frame[y].findIndex((_, i) => frame[y].slice(i, i + 6).every((v) => v === BAND))
    if (x >= 0 && frame[y].slice(x, x + 6).length === 6) return { x: x - 5, y: y - 2 }
  }
  return null
}

/** Animação a partir de matrizes. Cada frame vira um canvas 32×32 na primeira vez que é desenhado. */
export function fromMatrices(opts: { fps: number; originX: number; frames: Frame[] }): Animation {
  const cache: HTMLCanvasElement[] = []
  const heads = opts.frames.map(findHead)
  const render = (frame: Frame): HTMLCanvasElement => {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = ART
    const ctx = canvas.getContext('2d')!
    frame.forEach((row, y) =>
      row.forEach((idx, x) => {
        if (idx === 0) return
        ctx.fillStyle = COLORS[idx]
        ctx.fillRect(x, y, 1, 1)
      })
    )
    return canvas
  }
  return {
    fps: opts.fps,
    frameCount: opts.frames.length,
    originX: opts.originX,
    draw(ctx, i) {
      cache[i] ??= render(opts.frames[i])
      ctx.drawImage(cache[i], 0, 0)
    },
    head: (i) => heads[i] ?? null
  }
}
