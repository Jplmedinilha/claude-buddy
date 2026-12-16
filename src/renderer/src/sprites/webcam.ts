import { compose, fromMatrices } from './draw'
import { ART } from './types'

/**
 * Webcam da reunião, presa na borda de cima do card e virada para os bonecos (lente à direita). O pé fica sobre a borda
 * e a presilha desce pela frente dela. Corpo `g`/`G`, lente `k` com vidro `i` e brilho `w`, LED `r`.
 */
const BODY = [
  '.gggggggg.',
  'gGGGG....g',
  'gG.GG....g',
  'gGGGG....g',
  'gGGGG....g',
  '.gggggggg.',
  '...gggg...',
  '...gGGg...',
  '...gggg...'
] as const

/** O que vai no buraco da lente (colunas 5–8, linhas 1–4): o aro preto e o vidro, coberto pelo obturador cinza. */
const LENS = {
  closed: ['gkkg', 'kGGk', 'kGGk', 'gkkg'],
  half: ['gkkg', 'kGwk', 'kGik', 'gkkg'],
  open: ['gkkg', 'kiwk', 'kiik', 'gkkg']
} as const

/** LED na coluna 2, linha 2: apagado ou aceso (câmera ligada). */
const LED = { off: ['g'], on: ['r'] } as const

/** Linha do desenho que fica na borda do card: as de baixo são a presilha, na frente da borda. */
const EDGE_ROW = 7
const TOP = ART - BODY.length

const frame = (lens: readonly string[], led: readonly string[]) =>
  compose({ px: BODY, x: 0, y: TOP }, { px: lens, x: 5, y: TOP + 1 }, { px: led, x: 2, y: TOP + 2 })

/** Quadros: 0 = obturador fechado, 1 = meio aberto, 2 = aberto com o LED aceso. A origem é a borda esquerda. */
export const webcam = fromMatrices({
  fps: 1,
  originX: 0,
  baseY: TOP + EDGE_ROW,
  frames: [frame(LENS.closed, LED.off), frame(LENS.half, LED.off), frame(LENS.open, LED.on)]
})

const SHUTTER_STEP_MS = 120

/** Quadro do obturador `now - changedAt` ms depois de ligar (`open`) ou desligar a câmera. */
export function shutterFrame(open: boolean, changedAt: number, now: number): number {
  if (now - changedAt >= SHUTTER_STEP_MS) return open ? 2 : 0
  return 1
}

/** Queda (com gravidade), primeiro quique e segundo quique, em ms. */
const FALL_MS = 350
const BOUNCE_MS = 220
const SMALL_BOUNCE_MS = 130
/** Quanto dura a chegada (e a saída, que é a mesma curva ao contrário). */
export const DROP_MS = FALL_MS + BOUNCE_MS + SMALL_BOUNCE_MS
const BOUNCE_PX = 5
const SMALL_BOUNCE_PX = 2

/**
 * Quantos pixels de arte acima do lugar ela está `elapsed` ms depois de começar a cair de `height` px: cai, quica 5 px,
 * quica 2 px e para. Negativo = acima. Para a saída, use `dropOffset(DROP_MS - elapsed, height)`.
 */
export function dropOffset(elapsed: number, height: number): number {
  if (elapsed <= 0) return -height
  if (elapsed < FALL_MS) {
    const u = elapsed / FALL_MS
    return -Math.round(height * (1 - u * u))
  }
  const hop = (t: number, ms: number, px: number): number => {
    const u = t / ms
    return -Math.round(px * 4 * u * (1 - u))
  }
  if (elapsed < FALL_MS + BOUNCE_MS) return hop(elapsed - FALL_MS, BOUNCE_MS, BOUNCE_PX)
  if (elapsed < DROP_MS) return hop(elapsed - FALL_MS - BOUNCE_MS, SMALL_BOUNCE_MS, SMALL_BOUNCE_PX)
  return 0
}
