/** Janela transparente onde os bonequinhos andam: o card fica embaixo e as duas cadeiras de praia à direita dele. */
export const WIN = { w: 600, h: 250 } as const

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

export const cardFor = (compact: boolean): Rect => (compact ? COMPACT : NORMAL)
