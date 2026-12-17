import { paint } from './draw'
import type { AnimName } from './index'

/**
 * Camada de música, por cima de qualquer animação: fone de ouvido, balanço e notinhas.
 * Tudo é posicionado a partir da cabeça (`Animation.head`), então vale para animações futuras.
 */

/** Fone sobre o chapéu: arco cinza e conchas azuis. A primeira linha fica 1 px acima da copa. */
const HEADPHONES = [
  '.....GGGGGG.....',
  '....G......G....',
  '...G........G...',
  '...G........G...',
  '...G........G...',
  '..uU........Uu..',
  '..uU........Uu..',
  '..uU........Uu..'
] as const

/** Colcheia dourada (3×4). */
const NOTE = ['.ss', '.s.', 'ss.', 'ss.'] as const

export type PhonesPose = 'off' | 'high' | 'low' | 'on'

/** Quanto o fone (ou o headset) está acima da cabeça em cada pose (pôr e tirar = ele descendo e subindo). */
export const LIFT: Record<Exclude<PhonesPose, 'off'>, number> = { high: 4, low: 2, on: 0 }
export const PHONES_STEP_MS = 250

/** Pose do fone `now - changedAt` ms depois de ligar (`on`) ou desligar o fone. */
export function phonesPose(on: boolean, changedAt: number, now: number): PhonesPose {
  const seq: PhonesPose[] = on ? ['high', 'low', 'on'] : ['low', 'high', 'off']
  return seq[Math.min(2, Math.max(0, Math.floor((now - changedAt) / PHONES_STEP_MS)))]
}

/**
 * Estados em que ele não dança: o aviso e o tonto precisam continuar claros, e no pulo, na comemoração sentado e no
 * alongamento o próprio movimento já é a dança (o fone acompanha a cabeça).
 */
export const NO_GROOVE: readonly AnimName[] = ['waving', 'dizzy', 'cheering', 'perchedCheering', 'stretching']

/** 120 bpm: sobe a cada batida, alternando o lado. */
const GROOVE = [
  { dx: 0, dy: 0 },
  { dx: -1, dy: -1 },
  { dx: 0, dy: 0 },
  { dx: 1, dy: -1 }
] as const
const GROOVE_MS = 1000

export function grooveOffset(t: number): { dx: number; dy: number } {
  const phase = ((t % GROOVE_MS) + GROOVE_MS) % GROOVE_MS
  return GROOVE[Math.floor((phase / GROOVE_MS) * GROOVE.length)]
}

const NOTE_EVERY_MS = 1400
const NOTE_LIFE_MS = 1000

/** Notinha subindo ao lado da cabeça (posição relativa à cabeça), ou `null` entre uma e outra. */
export function noteAt(t: number): { x: number; y: number } | null {
  const n = Math.floor(t / NOTE_EVERY_MS)
  const age = t - n * NOTE_EVERY_MS
  if (age >= NOTE_LIFE_MS) return null
  return { x: n % 2 === 0 ? 13 : 0, y: -6 - Math.floor(age / 250) }
}

/** Desenha fone e nota por cima do frame já desenhado. */
export function drawMusic(
  ctx: CanvasRenderingContext2D,
  head: { x: number; y: number },
  pose: PhonesPose,
  note: { x: number; y: number } | null
): void {
  if (pose !== 'off') paint(ctx, { px: HEADPHONES, x: head.x, y: head.y - 1 - LIFT[pose] })
  if (note) paint(ctx, { px: NOTE, x: head.x + note.x, y: head.y + note.y })
}
