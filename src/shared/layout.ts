/** Janela transparente onde os bonequinhos andam: o card fica embaixo e as duas cadeiras de praia à direita dele. */
export const WIN = { w: 600, h: 250 } as const

/** Cada boneco a mais que 3 ganha uma cadeira e um ponto de trabalho no chão, à direita (a distância entre os dois). */
export const EXTRA_PITCH = 84
/** Folga para o último ponto de trabalho do chão caber inteiro na janela. */
const EXTRA_MARGIN = 24

/** A janela do widget solto para até `maxBuddies` bonecos: até 3, a de sempre; mais que isso, ela cresce para a direita. */
export function winFor(maxBuddies: number): { w: number; h: number } {
  const extra = Math.max(0, maxBuddies - 3)
  return { w: extra > 0 ? WIN.w + EXTRA_MARGIN + extra * EXTRA_PITCH : WIN.w, h: WIN.h }
}

/** Lado de um quadro da pixel art, em pixels de arte (o `ART` dos sprites). */
export const ART_SIZE = 32

export interface Rect {
  x: number
  y: number
  w: number
  h: number
}

const NORMAL: Rect = { x: 100, y: WIN.h - 104, w: 360, h: 104 }
/** Só as barras: mesmo canto inferior esquerdo do normal, para nada pular ao trocar de modo. */
const COMPACT: Rect = { x: 100, y: WIN.h - 44, w: 200, h: 44 }
/** Quanto o card cresce com a barra do expediente. Ele fica preso embaixo: a borda de cima sobe. */
export const WORKDAY_BAR_H = 16

const taller = (r: Rect): Rect => ({ ...r, y: r.y - WORKDAY_BAR_H, h: r.h + WORKDAY_BAR_H })
const NORMAL_WORKDAY = taller(NORMAL)
const COMPACT_WORKDAY = taller(COMPACT)

/**
 * O card de cada modo; com a barra do expediente à mostra (`workday`), mais alto, com a borda de cima mais acima. Sempre o
 * mesmo objeto para o mesmo modo: quem desenha compara por identidade para saber se o card mudou.
 */
export function cardFor(compact: boolean, workday = false): Rect {
  if (compact) return workday ? COMPACT_WORKDAY : COMPACT
  return workday ? NORMAL_WORKDAY : NORMAL
}
