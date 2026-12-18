import { ART, type Animation, type Frame } from './types'

/** Cada caractere dos desenhos é um índice da paleta; '.' é transparente. */
const KEYS = '.oOhHkwgGbesuUicCrpv'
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
  '#9C6B3F', // C  papelão, sombra e fita
  '#E0483E', // r  vermelho: LED da webcam (o mesmo da luz "no ar") e o rosto do boneco bravo
  '#E86A92', // p  rosa: chapéu de festa, coração, fogos
  '#9B6BD3' //  v  violeta: fogos
]

/**
 * Cor do corpo (`o` e `O`) de cada boneco, um por slot: todos laranja, um pouco diferentes para dar para
 * distinguir. Por isso `o`/`O` só servem para o corpo e para o que é "dele" (braços, placa); objetos usam outras cores.
 */
export const TINTS = [
  ['#D97757', '#A9532F'], // o de sempre
  ['#E5603C', '#A83F22'], // mais avermelhado
  ['#EB9640', '#AE6526'], // mais dourado
  ['#C4603A', '#87391C'], // queimado
  ['#F2A27E', '#B8694A'], // pêssego
  ['#E3AE4C', '#A17725'] //  âmbar
] as const

/** Cor do índice `idx` da paleta para o boneco `tint`. */
export function colorOf(idx: number, tint = 0): string {
  if (idx === 1 || idx === 2) return TINTS[tint % TINTS.length][idx - 1]
  return COLORS[idx]
}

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

/** A cor de um caractere da paleta (`o`/`O` no tom do boneco `tint`). Caractere desconhecido lança erro. */
export function colorOfKey(key: string, tint = 0): string {
  const idx = KEYS.indexOf(key)
  if (idx < 0) throw new Error(`cor desconhecida '${key}' no sprite`)
  return colorOf(idx, tint)
}

/**
 * Pinta uma camada direto no contexto, em qualquer posição (para enfeites por cima do frame). `skip` deixa de fora os
 * pixels que um objeto da animação cobre (a camada passa por trás dele).
 */
export function paint(ctx: CanvasRenderingContext2D, { px, x, y }: Layer, tint = 0, skip?: (x: number, y: number) => boolean): void {
  px.forEach((row, r) => {
    for (let c = 0; c < row.length; c++) {
      const idx = KEYS.indexOf(row[c])
      if (idx <= 0) continue
      if (skip?.(x + c, y + r)) continue
      ctx.fillStyle = colorOf(idx, tint)
      ctx.fillRect(x + c, y + r, 1, 1)
    }
  })
}

const BAND = KEYS.indexOf('H')
const BODY_IDX = KEYS.indexOf('o')
const SHADE_IDX = KEYS.indexOf('O')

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

/** Primeira e última coluna com algum pixel em qualquer frame, relativas a `originX`. */
export function boundsOf(frames: Frame[], originX: number): { left: number; right: number } {
  let min = ART
  let max = -1
  for (const frame of frames) {
    for (const row of frame) {
      row.forEach((idx, x) => {
        if (idx === 0) return
        min = Math.min(min, x)
        max = Math.max(max, x)
      })
    }
  }
  return max < 0 ? { left: 0, right: 0 } : { left: min - originX, right: max + 1 - originX }
}

/** Animação a partir de matrizes. Cada frame vira um canvas 32×32 (um por cor) na primeira vez que é desenhado. */
export function fromMatrices(opts: { fps: number; originX: number; frames: Frame[]; baseY?: number }): Animation {
  const cache = new Map<number, HTMLCanvasElement>()
  const heads = opts.frames.map(findHead)
  const render = (frame: Frame, tint: number): HTMLCanvasElement => {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = ART
    const ctx = canvas.getContext('2d')!
    frame.forEach((row, y) =>
      row.forEach((idx, x) => {
        if (idx === 0) return
        ctx.fillStyle = colorOf(idx, tint)
        ctx.fillRect(x, y, 1, 1)
      })
    )
    return canvas
  }
  return {
    fps: opts.fps,
    frameCount: opts.frames.length,
    originX: opts.originX,
    baseY: opts.baseY,
    bounds: boundsOf(opts.frames, opts.originX),
    draw(ctx, i, tint = 0) {
      const key = tint * opts.frames.length + i
      let canvas = cache.get(key)
      if (!canvas) cache.set(key, (canvas = render(opts.frames[i], tint)))
      ctx.drawImage(canvas, 0, 0)
    },
    head: (i) => heads[i] ?? null,
    covers(i, x, y) {
      const idx = opts.frames[i]?.[y]?.[x] ?? 0
      return idx !== 0 && idx !== BODY_IDX && idx !== SHADE_IDX
    }
  }
}
