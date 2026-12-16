import { WIN, type Rect } from '../../shared/layout'

/** Onde cada bonequinho pisa: a borda de cima do card ou o chão ao lado dele (base da janela). */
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

/** Beiradas por onde eles sobem e descem do card (lado direito, perto das cadeiras). */
const cardEdge = (card: Rect): number => card.x + card.w - 16
const groundEdge = (card: Rect): number => card.x + card.w + 14

export const floorY = (floor: Floor, card: Rect): number => (floor === 'card' ? card.y : WIN.h)

/** Lugares de descanso: a cadeira de sempre, a segunda (espelhada, do outro lado do cooler) e a beirada do card. */
export const REST_IDS = ['chair', 'chair2', 'perch'] as const
export type RestId = (typeof REST_IDS)[number]

export interface Places {
  rest: Record<RestId, Spot>
  /** Pontos de trabalho, do preferido (perto das cadeiras) para o último. */
  work: Spot[]
  /** Onde dois se encontram para um brinde ou um toca-aqui. */
  meet: Spot[]
  /** Fora da janela, à direita: por onde um boneco chega e vai embora. */
  exit: Spot
}

/** Canto esquerdo da borda de cima do card: fica livre para a webcam da reunião. */
export const LEFT_RESERVE = 44
/** Onde a webcam da reunião fica presa (borda esquerda dela), dentro do canto reservado. */
export const webcamSpot = (card: Rect): Spot => ({ x: card.x + 6, floor: 'card' })
/** Distância entre dois pontos de trabalho: a bancada do martelo de um não encosta no corpo do vizinho. */
const PITCH = 84
/** A segunda cadeira fica do outro lado do cooler, virada para a primeira. */
const CHAIR_GAP = 84

export function placesFor(card: Rect): Places {
  // A cadeira fica encostada no canto direito do card (pode cobrir o %; quando ele sai, aparece).
  const chair: Spot = { x: card.x + card.w + 12, floor: 'ground' }
  const chair2: Spot = { x: chair.x + CHAIR_GAP, floor: 'ground' }
  const onCard: Spot[] = []
  for (let x = card.x + LEFT_RESERVE + 27; x <= card.x + card.w - 39; x += PITCH) onCard.unshift({ x, floor: 'card' })
  // No card compacto não cabem três: o que faltar fica no chão, depois das cadeiras.
  const onGround: Spot[] = []
  for (let x = chair2.x + PITCH; x <= WIN.w - 63; x += PITCH) onGround.push({ x, floor: 'ground' })
  const work = [...onCard, ...onGround]
  return {
    rest: { chair, chair2, perch: { x: card.x + 72, floor: 'card' } },
    work,
    meet: [{ x: chair.x + CHAIR_GAP / 2, floor: 'ground' }, ...onCard],
    exit: { x: WIN.w + 40, floor: 'ground' }
  }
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
