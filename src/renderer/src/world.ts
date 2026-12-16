import { WIN, type Rect } from '../../shared/layout'
import type { BuddyState } from '../../shared/types'

/** Onde o bonequinho pisa: a borda de cima do card ou o chão ao lado dele (base da janela). */
export type Floor = 'card' | 'ground'
export interface Spot {
  x: number
  floor: Floor
}
export interface Point {
  x: number
  y: number
}
export interface Segment {
  from: Point
  to: Point
  hop: boolean
  ms: number
  /** Onde ele fica ao terminar o trecho. */
  end: Spot
}

const WALK_PX_PER_S = 70
const HOP_MS = 520
export const HOP_HEIGHT = 40

/** Beiradas por onde ele sobe e desce do card (lado direito). */
const cardEdge = (card: Rect): number => card.x + card.w - 16
const groundEdge = (card: Rect): number => card.x + card.w + 14

export const floorY = (floor: Floor, card: Rect): number => (floor === 'card' ? card.y : WIN.h)

export function spotFor(state: BuddyState, card: Rect): Spot {
  // Idle: cadeira encostada no canto direito do card (pode cobrir o %; quando ele sai, aparece).
  // Trabalho: em cima do card, perto da beirada, para a ida e a volta serem rápidas.
  return state === 'idle'
    ? { x: card.x + card.w + 12, floor: 'ground' }
    : { x: card.x + card.w - 130, floor: 'card' }
}

function walk(x0: number, x1: number, floor: Floor, card: Rect): Segment[] {
  if (x0 === x1) return []
  const y = floorY(floor, card)
  return [{ from: { x: x0, y }, to: { x: x1, y }, hop: false, ms: (Math.abs(x1 - x0) / WALK_PX_PER_S) * 1000, end: { x: x1, floor } }]
}

export function pathTo(from: Spot, to: Spot, card: Rect): Segment[] {
  if (from.floor === to.floor) return walk(from.x, to.x, to.floor, card)
  const fromEdge = from.floor === 'card' ? cardEdge(card) : groundEdge(card)
  const toEdge = to.floor === 'card' ? cardEdge(card) : groundEdge(card)
  const hop: Segment = {
    from: { x: fromEdge, y: floorY(from.floor, card) },
    to: { x: toEdge, y: floorY(to.floor, card) },
    hop: true,
    ms: HOP_MS,
    end: { x: toEdge, floor: to.floor }
  }
  return [...walk(from.x, fromEdge, from.floor, card), hop, ...walk(toEdge, to.x, to.floor, card)]
}

/**
 * Posição em um trecho. No pulo, sobe antes de avançar (e na descida avança antes de cair),
 * para os pés não atravessarem a quina do card.
 */
export function pointAt(seg: Segment, p: number): Point {
  if (!seg.hop) return { x: seg.from.x + (seg.to.x - seg.from.x) * p, y: seg.from.y }
  const goingUp = seg.to.y < seg.from.y
  const px = goingUp ? p * p : 1 - (1 - p) * (1 - p)
  return {
    x: seg.from.x + (seg.to.x - seg.from.x) * px,
    y: seg.from.y + (seg.to.y - seg.from.y) * p - Math.sin(Math.PI * p) * HOP_HEIGHT
  }
}
