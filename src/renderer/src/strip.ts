import { PILL_W, pillRight, slotX, type StripLayout } from '../../shared/taskbar'
import { DEFAULT_MAX_BUDDIES } from '../../shared/prefs'
import { SHOW_MS, SHOW_RANK, type ShowLevel } from '../../shared/workday'
import { STRETCH_MS } from './sprites/stretching'
import { REST_RESET_MS, STRETCH_AFTER_MS, WORKER_CHEER_MS, type LifeOptions } from './stage'
import type { BuddyState, CrewMember } from '../../shared/types'
import { animationFor, type AnimName } from './sprites'
import { ART } from './sprites/types'

/**
 * O palco da faixa da barra de tarefas: onde cada boneco descansa (dos dois lados da pílula) e, de vez em quando, um
 * passeio: subir na pílula e andar em cima das barras, sentar na beirada dela, trocar de lado ou trocar de lugar com o
 * vizinho. Lógica pura (o tempo e o acaso chegam de fora), como `stage.ts`.
 *
 * Os lugares de cada lado ficam sempre juntos, a partir da pílula (0, 1, 2): quem sai abre espaço e os de fora andam um
 * lugar para dentro. O lugar novo de quem passeia já fica reservado na saída, então dois nunca param no mesmo.
 */

export type Side = 'left' | 'right'
/** Onde um boneco descansa: o lado da pílula e o lugar, a partir dela. */
export interface Home {
  side: Side
  i: number
}

/** O quadro de um boneco agora: canto de cima à esquerda (DIP, na janela), a animação e se vai a cadeira de praia junto. */
export interface Pose {
  x: number
  y: number
  anim: AnimName
  /** Espelhado (virado para a esquerda). */
  flip: boolean
  chair: boolean
}

interface Point {
  x: number
  y: number
}

interface Leg {
  from: Point
  to: Point
  ms: number
  anim: AnimName
  flip: boolean
  /** Altura do pulo (DIP); 0 = anda reto. */
  arc: number
  chair: boolean
}

interface Trip {
  legs: Leg[]
  start: number
  ms: number
  /** Só o passeio em cima da pílula (para o teste). */
  kind: TripKind
}

export type TripKind = 'cross' | 'visit' | 'swap' | 'shift'

interface Member {
  state: BuddyState
  home: Home
  /** Trabalhando desde (para o alongamento), como no palco do card. */
  activeSince: number | null
  idleSince: number
}

/** O aviso, o tonto e o prompt barrado pelo filtro vencem a festa. */
const NO_PARTY: readonly BuddyState[] = ['waving', 'dizzy', 'shredding']

/** Velocidade a pé, em pixels de arte por segundo (a mesma do palco do card: 70 px/s na escala 3). */
const WALK_ART_PER_S = 23
const HOP_MS = 520
/** Altura do pulo para subir e descer da pílula, em pixels de arte. */
const HOP_ART = 8
/** Do centro do boneco até a beirada da pílula, no chão (antes de pular) e lá em cima (depois de pular). */
const EDGE_FLOOR_ART = 4
const EDGE_PILL_ART = 10
/** Onde ele senta: longe das pontas da pílula, para as pernas ficarem na frente das barras. */
const PERCH_MARGIN_ART = 20
const PERCH_MS: [number, number] = [5_000, 10_000]
/** "Às vezes": um passeio de cada vez, com uma pausa entre um e outro. */
const FIRST_TRIP_MS: [number, number] = [10_000, 25_000]
const TRIP_PAUSE_MS: [number, number] = [30_000, 70_000]

const other = (side: Side): Side => (side === 'left' ? 'right' : 'left')
const sameHome = (a: Home, b: Home): boolean => a.side === b.side && a.i === b.i

/** Posição num trecho. No pulo, sobe antes de avançar (e na descida avança antes de cair), como no palco do card. */
export function pointAt(leg: Leg, p: number): Point {
  const dx = leg.to.x - leg.from.x
  const dy = leg.to.y - leg.from.y
  if (leg.arc === 0) return { x: leg.from.x + dx * p, y: leg.from.y + dy * p }
  const px = leg.to.y < leg.from.y ? p * p : 1 - (1 - p) * (1 - p)
  return { x: leg.from.x + dx * px, y: leg.from.y + dy * p - Math.sin(Math.PI * p) * leg.arc }
}

export interface StripStageOptions {
  rng?: () => number
}

export class StripStage {
  private layout: StripLayout | null = null
  private readonly members = new Map<number, Member>()
  private readonly trips = new Map<number, Trip>()
  private motion = true
  private started = false
  private nextTripAt = Infinity
  private readonly rng: () => number
  private party: { level: ShowLevel; started: number; until: number } | null = null
  /** Slot → até quando se alonga (na frente da cadeira, no lugar dele). */
  private readonly stretches = new Map<number, number>()
  private life: LifeOptions = { stretch: false, beerTime: true }

  constructor({ rng = Math.random }: StripStageOptions = {}) {
    this.rng = rng
  }

  /** Alongamento ligado ou não (a hora da cerveja não muda nada aqui: na faixa não há brinde). */
  setLife(life: LifeOptions): void {
    this.life = { ...life }
    if (!life.stretch) this.stretches.clear()
  }

  /**
   * Comemoração, com a mesma tabela do palco do card: cada um no seu lugar (quem está passeando, ao chegar). Nenhum
   * passeio novo começa enquanto ela durar. Sem fogos aqui: a janela é do tamanho da barra de tarefas.
   */
  celebrate(level: ShowLevel, now: number, ms = SHOW_MS[level]): boolean {
    if (!this.motion) return false
    if (this.party && now < this.party.until && SHOW_RANK[level] <= SHOW_RANK[this.party.level]) return false
    this.party = { level, started: now, until: now + ms }
    return true
  }

  /** Painel de debug: o boneco `slot` se alonga agora (se estiver parado). */
  stretchNow(slot: number, now: number): boolean {
    const m = this.members.get(slot)
    if (!m || m.state !== 'idle' || !this.motion) return false
    this.stretches.set(slot, now + STRETCH_MS)
    return true
  }

  /** Mudou a tela (escala, altura da barra) ou escondeu os bonecos: os passeios acabam e cada um aparece no lugar. */
  setLayout(layout: StripLayout | null): void {
    const next = layout && layout.unit > 0 ? layout : null
    const key = (l: StripLayout | null): string => (l ? `${l.unit}:${l.scale}:${l.height}:${l.lift}:${l.width}:${l.perSide}` : '')
    if (key(next) === key(this.layout)) return
    this.layout = next
    this.trips.clear()
  }

  /** Com movimento reduzido (e sem "Forçar animações"), ninguém passeia. */
  setMotion(motion: boolean): void {
    if (motion === this.motion) return
    this.motion = motion
    if (!motion) {
      this.trips.clear()
      this.party = null
      this.stretches.clear()
    }
  }

  setCrew(crew: readonly CrewMember[], now: number): void {
    if (!this.started) {
      this.started = true
      this.nextTripAt = now + this.between(FIRST_TRIP_MS)
    }
    const seen = new Set(crew.map((m) => m.slot))
    // Primeiro quem saiu: os de fora fecham o espaço, e quem chegou fica com o primeiro lugar livre.
    for (const [slot, m] of [...this.members]) {
      if (seen.has(slot)) continue
      this.members.delete(slot)
      this.trips.delete(slot)
      this.stretches.delete(slot)
      this.close(m.home, now)
    }
    for (const { slot, state } of crew) {
      const m = this.members.get(slot)
      if (!m) {
        this.members.set(slot, { state, home: this.arrival(), activeSince: now, idleSince: now })
        continue
      }
      if (state !== 'idle') this.stretches.delete(slot)
      if (m.state === 'idle' && state !== 'idle' && (m.activeSince === null || now - m.idleSince >= REST_RESET_MS)) m.activeSince = now
      if (m.state !== 'idle' && state === 'idle') {
        m.idleSince = now
        if (this.life.stretch && this.motion && m.activeSince !== null && now - m.activeSince >= STRETCH_AFTER_MS) {
          this.stretches.set(slot, now + STRETCH_MS)
          m.activeSince = null
        }
      }
      m.state = state
    }
  }

  /** Avança o relógio: tira os passeios que acabaram e, de vez em quando, começa outro. Devolve se começou um. */
  tick(now: number): boolean {
    for (const [slot, trip] of this.trips) if (now >= trip.start + trip.ms) this.trips.delete(slot)
    for (const [slot, until] of this.stretches) if (now >= until) this.stretches.delete(slot)
    if (this.party && now >= this.party.until) this.party = null
    if (this.party || this.stretches.size > 0) return false
    if (!this.motion || !this.layout || this.trips.size > 0 || this.members.size === 0 || now < this.nextTripAt) return false
    this.nextTripAt = now + this.between(TRIP_PAUSE_MS)
    const options: (() => void)[] = []
    for (const [slot, m] of this.members) {
      options.push(() => this.cross(slot, now))
      if (this.layout.lift > 0 && m.state === 'idle') options.push(() => this.visit(slot, now), () => this.visit(slot, now))
      const next = [...this.members].find(([, o]) => o.home.side === m.home.side && o.home.i === m.home.i + 1)
      if (next) options.push(() => this.swap(slot, next[0], now))
    }
    options[Math.floor(this.rng() * options.length)]()
    return true
  }

  /** Onde e como desenhar o boneco `slot` em `t`. `null` = ele não está na faixa (ou não cabe boneco). */
  pose(slot: number, t: number): Pose | null {
    const m = this.members.get(slot)
    if (!m || !this.layout) return null
    const trip = this.trips.get(slot)
    if (trip && t < trip.start + trip.ms) {
      let elapsed = Math.max(0, t - trip.start)
      for (const leg of trip.legs) {
        if (elapsed < leg.ms) {
          const p = pointAt(leg, leg.ms > 0 ? elapsed / leg.ms : 1)
          return { ...p, anim: leg.anim, flip: leg.flip, chair: leg.chair }
        }
        elapsed -= leg.ms
      }
    }
    return this.rest(slot, m, t)
  }

  /** A comemoração em andamento, para os testes. */
  get celebrating(): ShowLevel | null {
    return this.party?.level ?? null
  }

  /** Onde cada um descansa (ou vai descansar, se está passeando). */
  homes(): Map<number, Home> {
    return new Map([...this.members].map(([slot, m]) => [slot, { ...m.home }]))
  }

  /** O passeio em andamento de `slot`, para os testes. */
  trip(slot: number): TripKind | null {
    return this.trips.get(slot)?.kind ?? null
  }

  // ---------- lugares ----------

  /** Quem chega fica do lado esquerdo (como antes), no primeiro lugar livre; cheio, do outro lado. */
  private arrival(): Home {
    const left = this.count('left')
    return left < (this.layout?.perSide ?? DEFAULT_MAX_BUDDIES) ? { side: 'left', i: left } : { side: 'right', i: this.count('right') }
  }

  private count(side: Side): number {
    return [...this.members.values()].filter((m) => m.home.side === side).length
  }

  /** Alguém deixou `home`: quem estava mais para fora do mesmo lado anda um lugar para dentro. */
  private close(home: Home, now: number): void {
    for (const [slot, m] of this.members) {
      if (m.home.side === home.side && m.home.i > home.i) this.move(slot, { side: home.side, i: m.home.i - 1 }, now, 'shift')
    }
  }

  /** Muda o lugar de descanso de `slot`; com movimento, ele vai andando de onde está descansando agora. */
  private move(slot: number, home: Home, now: number, kind: TripKind): void {
    const m = this.members.get(slot)!
    // Quem estava no meio de outro passeio aparece no lugar de descanso antes de sair de novo.
    this.trips.delete(slot)
    const from = m.home
    m.home = home
    if (sameHome(from, home)) return
    this.go(slot, this.standUp(m, from).concat(this.route(this.floorAt(from), this.floorAt(home))), now, kind)
  }

  private go(slot: number, legs: Leg[], now: number, kind: TripKind): void {
    if (!this.motion || !this.layout || legs.length === 0) return
    this.trips.set(slot, { legs, start: now, ms: legs.reduce((sum, l) => sum + l.ms, 0), kind })
  }

  // ---------- passeios ----------

  /** Passa para o outro lado da pílula (por cima dela, se der) e fica no lugar mais perto dela; os de lá abrem espaço. */
  private cross(slot: number, now: number): void {
    const m = this.members.get(slot)!
    const from = m.home
    const to: Home = { side: other(from.side), i: 0 }
    for (const [s, o] of [...this.members]) if (o.home.side === to.side) this.move(s, { side: to.side, i: o.home.i + 1 }, now, 'shift')
    m.home = to
    this.close(from, now)
    this.go(slot, this.standUp(m, from).concat(this.route(this.floorAt(from), this.floorAt(to))), now, 'cross')
  }

  /** Sobe na pílula, anda até um ponto em cima das barras, senta na beirada um pouco e volta para o mesmo lugar. */
  private visit(slot: number, now: number): void {
    const m = this.members.get(slot)!
    const l = this.layout!
    const u = this.u()
    const lo = l.pillX + PERCH_MARGIN_ART * u
    const hi = pillRight(l) - PERCH_MARGIN_ART * u
    const seat = this.toLeft(lo + this.rng() * Math.max(0, hi - lo))
    const top: Point = { x: seat, y: this.roofY() }
    const perched: Point = { x: seat, y: l.pillTop - (animationFor('perched').baseY ?? ART) * u }
    const home = this.floorAt(m.home)
    const sit: Leg = { from: perched, to: perched, ms: this.between(PERCH_MS), anim: 'perched', flip: false, arc: 0, chair: false }
    this.go(slot, [...this.standUp(m, m.home), ...this.route(home, top), sit, ...this.route(top, home)], now, 'visit')
  }

  /** Troca de lugar com o vizinho do mesmo lado: os dois vão andando ao mesmo tempo. */
  private swap(a: number, b: number, now: number): void {
    const ma = this.members.get(a)!
    const mb = this.members.get(b)!
    const [ha, hb] = [ma.home, mb.home]
    this.move(a, hb, now, 'swap')
    this.move(b, ha, now, 'swap')
  }

  // ---------- caminhos ----------

  /** DIP por pixel de arte. */
  private u(): number {
    return this.layout!.unit / this.layout!.scale
  }

  /** Centro do boneco ↔ canto esquerdo do quadro dele. */
  private toLeft(center: number): number {
    return center - (ART / 2) * this.u()
  }

  private center(p: Point): number {
    return p.x + (ART / 2) * this.u()
  }

  private floorAt(home: Home): Point {
    return { x: slotX(this.layout!, home.i, home.side === 'right'), y: this.layout!.slotTop }
  }

  /** Topo do quadro de quem anda em cima da pílula: os pés na borda de cima dela. */
  private roofY(): number {
    return this.layout!.pillTop - this.layout!.slot
  }

  private onPill(p: Point): boolean {
    return p.y < this.layout!.slotTop
  }

  /** Lado da pílula em que um ponto do chão fica. */
  private sideOf(p: Point): Side {
    return this.center(p) < this.layout!.pillX + PILL_W / 2 ? 'left' : 'right'
  }

  /** Parado no lugar dele: o estado, a comemoração (pula na frente da cadeira) ou o alongamento. */
  private rest(slot: number, m: Member, t: number): Pose {
    const base = { ...this.floorAt(m.home), flip: m.home.side === 'right', chair: m.state === 'idle' }
    const p = this.party
    const cheer =
      !!p && t >= p.started && t < p.until && !NO_PARTY.includes(m.state) &&
      (m.state === 'idle' || p.level === 'finale' || t - p.started < WORKER_CHEER_MS)
    if (cheer) return { ...base, anim: 'cheering' }
    const until = this.stretches.get(slot)
    if (until !== undefined && t < until) return { ...base, anim: 'stretching' }
    return { ...base, anim: m.state }
  }

  /** Quem está na cadeira levanta antes de sair (a cadeira some quando ele sai e volta com ele). */
  private standUp(m: Member, from: Home): Leg[] {
    if (m.state !== 'idle' || !this.motion) return []
    const a = animationFor('standUp')
    const at = this.floorAt(from)
    return [{ from: at, to: at, ms: (a.frameCount / a.fps) * 1000, anim: 'standUp', flip: from.side === 'right', arc: 0, chair: true }]
  }

  private walk(from: Point, to: Point): Leg[] {
    if (from.x === to.x && from.y === to.y) return []
    const ms = (Math.abs(to.x - from.x) / (WALK_ART_PER_S * this.u())) * 1000
    return [{ from, to, ms, anim: 'walk', flip: to.x < from.x, arc: 0, chair: false }]
  }

  private hop(from: Point, to: Point): Leg {
    return { from, to, ms: HOP_MS, anim: 'walk', flip: to.x < from.x, arc: HOP_ART * this.u(), chair: false }
  }

  /** As beiradas da pílula de um lado: onde ele pula no chão e onde cai lá em cima. */
  private edge(side: Side): { floor: Point; pill: Point } {
    const l = this.layout!
    const u = this.u()
    const out = side === 'left' ? l.pillX - EDGE_FLOOR_ART * u : pillRight(l) + EDGE_FLOOR_ART * u
    const inn = side === 'left' ? l.pillX + EDGE_PILL_ART * u : pillRight(l) - EDGE_PILL_ART * u
    return { floor: { x: this.toLeft(out), y: l.slotTop }, pill: { x: this.toLeft(inn), y: this.roofY() } }
  }

  /**
   * O caminho entre dois pontos (no chão ou em cima da pílula). De um lado do chão para o outro, passa por cima da pílula;
   * com a barra em cima da tela (sem espaço acima), passa na frente dela.
   */
  private route(from: Point, to: Point): Leg[] {
    const up = this.onPill(from)
    const down = this.onPill(to)
    if (up === down) {
      if (up || this.layout!.lift === 0 || this.sideOf(from) === this.sideOf(to)) return this.walk(from, to)
      // Chão a chão, de um lado para o outro: sobe do lado de onde sai e desce do lado de onde vai.
      const mid = this.edge(this.sideOf(to)).pill
      return [...this.route(from, mid), ...this.route(mid, to)]
    }
    if (!up) {
      const e = this.edge(this.sideOf(from))
      return [...this.walk(from, e.floor), this.hop(e.floor, e.pill), ...this.walk(e.pill, to)]
    }
    const e = this.edge(this.sideOf(to))
    return [...this.walk(from, e.pill), this.hop(e.pill, e.floor), ...this.walk(e.floor, to)]
  }

  private between([a, b]: [number, number]): number {
    return a + this.rng() * (b - a)
  }
}
