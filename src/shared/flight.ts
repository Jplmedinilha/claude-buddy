import { FESTIVE_KINDS, type FestiveKind } from './festive'
import { ART_SIZE, type Rect } from './layout'
import { BUDDY_LIMIT } from './prefs'

/**
 * O boneco jogado pela tela: o voo, a queda, a reação (tonto e bravo) e a volta a pé para o lugar dele. Lógica pura, com
 * o tempo injetado: quem chama `step` é o main, que só move a janelinha para a posição devolvida.
 *
 * Tudo em DIP da área de trabalho inteira (todos os monitores), e a posição do boneco é sempre a dos pés.
 */

export interface Point {
  x: number
  y: number
}

/** Um monitor. `ground` é a base da área de trabalho: o alto da barra de tarefas, ou a borda de baixo da tela. */
export interface Land extends Rect {
  ground: number
}

/** Um trecho do topo de uma janela onde dá para pousar e andar. */
export interface Roof {
  x1: number
  x2: number
  y: number
}

/** Menor largura de um telhado, e quanto ele precisa ter livre até o alto e até o chão do monitor. */
const ROOF_MIN = 60

/** Os telhados das janelas (`windows` da frente para trás): o que nenhuma janela da frente cobre do topo de cada uma. */
export function roofsOf(windows: readonly Rect[], lands: readonly Land[]): Roof[] {
  return windows.flatMap(({ x, y, w }, i) => {
    const covers = windows.slice(0, i).filter((front) => front.y <= y && y < front.y + front.h)
    return lands
      .filter((land) => y - land.y >= ROOF_MIN && land.ground - y >= ROOF_MIN)
      .flatMap((land) => {
        let parts: Roof[] = [{ x1: Math.max(x, land.x), x2: Math.min(x + w, land.x + land.w), y }]
        for (const front of covers) {
          parts = parts.flatMap(({ x1, x2 }) => [
            { x1, x2: Math.min(x2, front.x), y },
            { x1: Math.max(x1, front.x + front.w), x2, y }
          ])
        }
        return parts.filter((part) => part.x2 - part.x1 >= ROOF_MIN)
      })
  })
}

/** Lê a linha `windows l,t,r,b l,t,r,b` do PowerShell (da frente para trás). Nulo: não é essa linha, ou veio estragada. */
export function parseWindowsLine(line: string): Rect[] | null {
  const [head, ...items] = line.trim().split(/\s+/)
  if (head !== 'windows' || !items.every((item) => /^-?\d+(,-?\d+){3}$/.test(item))) return null
  return items.map((item) => {
    const [l, t, r, b] = item.split(',').map(Number)
    return { x: l, y: t, w: r - l, h: b - t }
  })
}

export type FlightAnim = 'flailing' | 'dizzy' | 'angry' | 'stomping'

/** O boneco agarrado no widget. `size` = lado do quadro (DIP); (`x`, `y`) = os pés, na janela do widget. */
export interface Grab extends Point {
  slot: number
  size: number
  /** Movimento reduzido: ao soltar, ele reaparece no lugar. */
  still: boolean
  /** A roupa da festa que ele vestia ao ser agarrado: vai com ele até voltar. */
  costume: FestiveKind | null
}

/** Um boneco saiu do lugar (o widget o esconde) ou o voo dele acabou. */
export interface Away {
  slot: number
  out: boolean
}

/** O que a janelinha desenha. */
export interface FlightLook {
  slot: number
  size: number
  anim: FlightAnim
  flip: boolean
  costume: FestiveKind | null
}

const finite = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)

/** Um ponto que veio do renderer. Nulo: não é um ponto. */
export function parsePoint(raw: unknown): Point | null {
  if (typeof raw !== 'object' || raw === null) return null
  const { x, y } = raw as Record<string, unknown>
  return finite(x) && finite(y) ? { x, y } : null
}

/** O slot de um boneco que veio do widget. Nulo: não existe. */
export const parseSlot = (raw: unknown): number | null =>
  finite(raw) && Number.isInteger(raw) && raw >= 0 && raw < BUDDY_LIMIT ? raw : null

/** O pedido de agarrar que veio do widget. Nulo: pedido inválido. */
export function parseGrab(raw: unknown): Grab | null {
  const feet = parsePoint(raw)
  if (!feet) return null
  const { size, still } = raw as Record<string, unknown>
  const slot = parseSlot((raw as Record<string, unknown>).slot)
  if (slot === null) return null
  if (!finite(size) || size < 8 || size > 256 || typeof still !== 'boolean') return null
  // Roupa desconhecida não impede o voo: ele só vai sem ela.
  const costume = FESTIVE_KINDS.find((k) => k === (raw as Record<string, unknown>).costume) ?? null
  return { slot, size, ...feet, still, costume }
}

/** Na mão, quanto os pés ficam abaixo do cursor (pixels de arte): ele pende pela cabeça. */
const HELD_ART = 24

/**
 * Os pés de quem está na mão, presos ao monitor do cursor e acima do chão dele: fora de todos os monitores (cursor perto
 * da borda de baixo), o arremesso viraria um pulo para casa.
 */
export function heldFeet(cursor: Point, size: number, land: Land): Point {
  return {
    x: Math.min(Math.max(cursor.x, land.x), land.x + land.w),
    y: Math.min(cursor.y + (HELD_ART * size) / ART_SIZE, land.ground)
  }
}

/** Pixels de tela por pixel de arte num monitor de escala `scale`: inteiro, para a pixel art ficar nítida. */
export const flightUnit = (size: number, scale: number): number => Math.max(1, Math.round((size / ART_SIZE) * scale))

/** Folga da janelinha (DIP): num monitor de outra escala, `flightUnit` arredonda para cima e o quadro cresce até isso. */
const WINDOW_SLACK = ART_SIZE / 2

/** A janelinha com os pés no centro da base. */
export function flightBounds(feet: Point, size: number): Rect {
  const side = Math.ceil(size) + WINDOW_SLACK
  return { x: Math.round(feet.x - side / 2), y: Math.round(feet.y) - side, w: side, h: side }
}

/** Onde ele está agora (os pés), o que faz e se olha para a esquerda. `done`: chegou ao lugar dele. */
export interface FlightPose extends Point {
  anim: FlightAnim
  flip: boolean
  done: boolean
}

export const DIZZY_MS = 1_500
export const ANGRY_MS = 2_000
/** A caminhada de volta leva no máximo isso: quanto mais longe, mais rápido ele anda. */
export const WALK_MAX_MS = 8_000
/** Depois de tanto tempo voltando sem chegar (uma janela que não para de se mexer), ele pula para casa. */
export const GIVE_UP_MS = 15_000
/** px/s: o passo mais lento da volta. */
export const MIN_SPEED = 90
export const HOP_MS = 520

/** Quanto o pulo sobe acima da ponta mais alta: assim ele sobe antes de descer, mesmo para um chão bem mais baixo. */
const HOP_ARC = 40
/** Quanto ele entra no monitor vizinho ao pular para o chão dele. */
const HOP_REACH = 40
const GRAVITY = 2_600
const MAX_THROW = 3_500
const THROW_WINDOW_MS = 100
const WALL_BOUNCE = -0.6
const GROUND_BOUNCE = -0.35
/** px/s: queda mais lenta que isso não quica. */
const BOUNCE_MIN = 600
/** Um `step` atrasado (PC suspenso, main ocupado) avança só isso. */
const MAX_STEP_MS = 32
const SUBSTEP_MS = 4

interface Hop {
  from: Point
  /** Nulo: para casa, onde quer que ela esteja quando ele chegar. */
  to: Point | null
  start: number
}

const inLand = (land: Land, x: number, y: number): boolean =>
  x >= land.x && x <= land.x + land.w && y >= land.y && y <= land.y + land.h
const spans = (land: Land, x: number): boolean => x >= land.x && x <= land.x + land.w

/** Um arremesso, da mão até o boneco chegar em casa. Enquanto não chega, quem chama avança com `step` a cada ~16 ms. */
export class Flight {
  private state: 'held' | 'air' | 'stand' | 'hop' | 'done' = 'held'
  private readonly lands: readonly Land[]
  private roofs: readonly Roof[] = []
  private home: Point
  private x: number
  private y: number
  private vx = 0
  private vy = 0
  private flip = false
  private last: number
  private samples: (Point & { t: number })[] = []
  private hurried = false
  private hop: Hop | null = null
  /** Quando parou da primeira queda. Uma queda depois dessa não recomeça a tontura. */
  private landedAt: number | null = null
  private speed = MIN_SPEED

  constructor(lands: readonly Land[], home: Point, now: number) {
    this.lands = lands
    this.home = home
    this.x = home.x
    this.y = home.y
    this.last = now
  }

  /** Na mão: os pés agora. As últimas amostras dão a velocidade do arremesso. */
  hold(feet: Point, now: number): void {
    if (this.state !== 'held') return
    this.x = feet.x
    this.y = feet.y
    this.samples = [...this.samples.filter((s) => now - s.t <= THROW_WINDOW_MS), { x: feet.x, y: feet.y, t: now }]
  }

  release(now: number): void {
    if (this.state !== 'held') return
    this.last = now
    if (this.hurried || !this.landAt(this.x, this.y)) return this.hopTo(null, now)
    this.state = 'air'
    const first = this.samples.find((s) => now - s.t <= THROW_WINDOW_MS)
    if (!first || first.t >= now) return
    const vx = ((this.x - first.x) / (now - first.t)) * 1000
    const vy = ((this.y - first.y) / (now - first.t)) * 1000
    const cap = Math.min(1, MAX_THROW / Math.max(1, Math.hypot(vx, vy)))
    this.vx = vx * cap
    this.vy = vy * cap
  }

  /** Os telhados de agora. Chegam com atraso: até lá, só o chão segura. */
  setRoofs(roofs: readonly Roof[]): void {
    this.roofs = roofs
  }

  setHome(home: Point): void {
    this.home = home
  }

  /** O Claude precisa de atenção: pula direto para casa. Na mão, só quando for solto. */
  hurry(now: number): void {
    if (this.state === 'held') this.hurried = true
    else if (this.state !== 'done' && !this.goingHome()) this.hopTo(null, now)
  }

  step(now: number): FlightPose {
    const dt = Math.min(Math.max(0, now - this.last), MAX_STEP_MS)
    this.last = now
    if (this.landedAt !== null && this.state !== 'done' && !this.goingHome()) {
      if (now - this.landedAt >= DIZZY_MS + ANGRY_MS + GIVE_UP_MS) this.hopTo(null, now)
    }
    const substeps = Math.ceil(dt / SUBSTEP_MS)
    for (let i = 0; i < substeps; i++) {
      if (this.state === 'air') this.fall(dt / substeps / 1000, now)
      else if (this.state === 'stand') this.stand(dt / substeps / 1000, now)
    }
    if (this.state === 'hop') this.advanceHop(now)
    return { x: this.x, y: this.y, anim: this.anim(now), flip: this.flip, done: this.state === 'done' }
  }

  private anim(now: number): FlightAnim {
    if (this.state === 'held' || this.state === 'air') return 'flailing'
    return this.state === 'stand' ? this.mood(now) : 'stomping'
  }

  private mood(now: number): 'dizzy' | 'angry' | 'stomping' {
    const since = now - (this.landedAt ?? now)
    if (since < DIZZY_MS) return 'dizzy'
    return since < DIZZY_MS + ANGRY_MS ? 'angry' : 'stomping'
  }

  /** O monitor do ponto. Na divisa de dois, o que ainda tem chão embaixo dele. */
  private landAt(x: number, y: number): Land | undefined {
    const here = this.lands.filter((land) => inLand(land, x, y))
    return here.find((land) => y <= land.ground) ?? here[0]
  }

  private fall(dt: number, now: number): void {
    // Primeiro de lado, depois na vertical: assim cada borda devolve só a velocidade que bateu nela.
    const x = this.x + this.vx * dt
    const beside = this.landAt(x, this.y)
    // A lateral da barra de tarefas do vizinho também é parede: ele não entra por baixo do chão de lá.
    if (beside && (this.y <= beside.ground || beside === this.landAt(this.x, this.y))) this.x = x
    else this.vx *= WALL_BOUNCE

    const land = this.landAt(this.x, this.y)!
    this.vy += GRAVITY * dt
    const y = this.y + this.vy * dt
    if (this.vy < 0) {
      if (this.landAt(this.x, y)) this.y = y
      else {
        this.y = land.y
        this.vy *= WALL_BOUNCE
      }
      return
    }
    const tops = this.roofs.filter((r) => this.x >= r.x1 && this.x <= r.x2 && r.y >= this.y && r.y <= y).map((r) => r.y)
    const floor = Math.min(land.ground, ...tops)
    if (y < floor) {
      this.y = y
      return
    }
    this.y = floor
    if (this.vy > BOUNCE_MIN) {
      this.vy *= GROUND_BOUNCE
      return
    }
    this.state = 'stand'
    this.landedAt ??= now
  }

  private stand(dt: number, now: number): void {
    const ground = this.lands.find((land) => land.ground === this.y && spans(land, this.x))
    if (!ground && !this.roofs.some((r) => r.y === this.y && this.x >= r.x1 && this.x <= r.x2)) {
      this.state = 'air'
      this.vx = 0
      this.vy = 0
      return
    }
    if (this.mood(now) !== 'stomping') return
    const left = this.home.x - this.x
    if (left === 0) return this.hopTo(null, now)
    const dir = Math.sign(left)
    this.flip = dir < 0
    // Nunca mais devagar: se o lugar dele mudar no caminho, ele não freia a cada mudança.
    this.speed = Math.max(this.speed, (Math.abs(left) / WALK_MAX_MS) * 1000)
    const x = this.x + dir * Math.min(Math.abs(left), this.speed * dt)
    const land = ground ?? this.landAt(this.x, this.y)
    if (!land || spans(land, x)) {
      this.x = x
      return
    }
    this.cross(land, x, dir, ground !== undefined, now)
  }

  /** Na borda do monitor: segue andando se der, senão pula para o chão do vizinho. Sem vizinho, pula para casa. */
  private cross(land: Land, x: number, dir: number, onGround: boolean, now: number): void {
    const rank = (l: Land): number => (spans(l, this.home.x) ? 0 : 1e6) + Math.abs(l.ground - this.y)
    const [next] = this.lands.filter((l) => l !== land && spans(l, x)).sort((a, b) => rank(a) - rank(b))
    if (!next) return this.hopTo(null, now)
    // Do telhado ele só continua andando: se o do vizinho não seguir na mesma altura, ele cai lá.
    if (next.ground === this.y || (!onGround && this.y >= next.y && this.y < next.ground)) {
      this.x = x
      return
    }
    const reach = Math.min(Math.abs(this.home.x - this.x), HOP_REACH)
    this.hopTo({ x: this.x + dir * reach, y: next.ground }, now)
  }

  private goingHome(): boolean {
    return this.state === 'hop' && this.hop?.to === null
  }

  private hopTo(to: Point | null, now: number): void {
    const from = { x: this.x, y: this.y }
    this.hop = { from, to, start: now }
    this.state = 'hop'
    const { x } = to ?? this.home
    if (x !== from.x) this.flip = x < from.x
  }

  private advanceHop(now: number): void {
    const { from, to, start } = this.hop!
    const end = to ?? this.home
    const p = Math.min(Math.max(0, (now - start) / HOP_MS), 1)
    if (p === 1) {
      this.x = end.x
      this.y = end.y
      this.state = to ? 'stand' : 'done'
      return
    }
    const top = Math.min(from.y, end.y) - HOP_ARC
    const up = Math.sqrt(from.y - top)
    const down = Math.sqrt(end.y - top)
    this.x = from.x + (end.x - from.x) * p
    this.y = top + ((up + down) * p - up) ** 2
  }
}
