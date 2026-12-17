import { WIN, winFor, type Rect } from '../../shared/layout'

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

/**
 * Lugares de descanso: a cadeira de sempre, a segunda (espelhada, do outro lado do cooler) e a beirada do card. Com mais
 * de 3 bonecos, mais cadeiras no chão à direita: a 3 e a 4 em par, com outro cooler no meio, e a 5.
 */
export const REST_IDS = ['chair', 'chair2', 'perch', 'chair3', 'chair4', 'chair5'] as const
export type RestId = (typeof REST_IDS)[number]
/** As cadeiras viradas para a esquerda (para a do par). */
export const flippedRest = (id: RestId): boolean => id === 'chair2' || id === 'chair4'

export interface Places {
  rest: Record<RestId, Spot>
  /** Os lugares de descanso que existem com este máximo de bonecos, na ordem de preferência. */
  restIds: RestId[]
  /** Largura da janela (cresce com o máximo de bonecos). */
  width: number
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

/** Até onde vai um ponto (de trabalho ou cadeira) no chão: o desenho inteiro dentro da janela. */
const lastGroundX = (width: number): number => width - 63

/** Os lugares do card `card` numa janela para até `maxBuddies` bonecos (veja `winFor`). */
export function placesFor(card: Rect, maxBuddies = 3): Places {
  const { w: width } = winFor(maxBuddies)
  // A cadeira fica encostada no canto direito do card (pode cobrir o %; quando ele sai, aparece).
  const chair: Spot = { x: card.x + card.w + 12, floor: 'ground' }
  const chair2: Spot = { x: chair.x + CHAIR_GAP, floor: 'ground' }
  // As extras seguem o mesmo ritmo: costas com costas a cada PITCH, e o par 3-4 de frente, como o 1-2.
  const chair3: Spot = { x: chair2.x + PITCH, floor: 'ground' }
  const chair4: Spot = { x: chair3.x + CHAIR_GAP, floor: 'ground' }
  const chair5: Spot = { x: chair4.x + PITCH, floor: 'ground' }
  const onCard: Spot[] = []
  for (let x = card.x + LEFT_RESERVE + 27; x <= card.x + card.w - 39; x += PITCH) onCard.unshift({ x, floor: 'card' })
  // No card compacto não cabem três: o que faltar fica no chão, depois das cadeiras.
  const onGround: Spot[] = []
  for (let x = chair2.x + PITCH; x <= lastGroundX(width); x += PITCH) onGround.push({ x, floor: 'ground' })
  const work = [...onCard, ...onGround]
  const rest = { chair, chair2, perch: { x: card.x + 72, floor: 'card' as const }, chair3, chair4, chair5 }
  const extra = Math.max(0, maxBuddies - 3)
  const extraIds = (['chair3', 'chair4', 'chair5'] as const).slice(0, extra).filter((id) => rest[id].x <= lastGroundX(width))
  return {
    rest,
    restIds: ['chair', 'chair2', 'perch', ...extraIds],
    width,
    work,
    meet: [{ x: chair.x + CHAIR_GAP / 2, floor: 'ground' }, ...onCard],
    exit: { x: width + 40, floor: 'ground' }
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
