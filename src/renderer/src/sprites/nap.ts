import type { Layer } from './draw'

/**
 * Cochilo na cadeira: os óculos escuros dão lugar aos olhos fechados (camada no rosto) e uns "z" sobem ao lado da cabeça,
 * 3 quadros a 2 fps. Com movimento reduzido, dorme do mesmo jeito, sem os "z".
 */
export const closedEyes = (head: { x: number; y: number }): Layer => ({
  px: ['oooooooo', 'oOOooOOo'],
  x: head.x + 4,
  y: head.y + 6
})

const Z = ['wwww', '..w.', '.w..', 'wwww'] as const
/** Onde o "z" de cada quadro fica, a partir da cabeça: sobe e vai para a direita. */
const Z_AT = [
  { x: 12, y: -1 },
  { x: 13, y: -4 },
  { x: 14, y: -7 }
] as const

export const zzzFrame = (t: number): number => Math.floor(t / 500) % 3

export const zzz = (head: { x: number; y: number }, frame: number): Layer => ({
  px: Z,
  x: head.x + Z_AT[frame].x,
  y: head.y + Z_AT[frame].y
})
