import type { Rect } from '../../shared/layout'
import { SHOW_MS, SHOW_RANK, type ShowLevel } from '../../shared/workday'
import { STRETCH_MS } from './sprites/stretching'
import { BUDDY_STATES, type BuddyState, type CrewMember } from '../../shared/types'
import { ANIMATIONS, type AnimName } from './sprites'
import { flippedRest, LEFT_RESERVE, placesFor, type Floor, type Places, type RestId, type Spot } from './world'

/**
 * O palco: decide onde cada bonequinho fica e quando dois fazem uma cena juntos. Lógica pura (o tempo e o acaso
 * chegam de fora), para dar para testar que eles nunca ficam um em cima do outro.
 *
 * Cada boneco trabalha num ponto de trabalho (`desk`) ou descansa num lugar (`home`); os dois são "grudentos": quem
 * troca de ferramenta continua no mesmo ponto, e quem termina volta para a cadeira de onde saiu.
 */

/** Para onde um boneco vai e o que ele faz ao chegar. */
export interface Goal {
  spot: Spot
  anim: AnimName
  /** Desenho espelhado (virado para a esquerda). */
  flip: boolean
  /** Quadro pelo relógio de todos: numa cena a dois, os dois batem juntos (brinde, toca-aqui). */
  sync: boolean
}

export const goalKey = (g: Goal): string => `${g.spot.floor}:${Math.round(g.spot.x)}:${g.anim}:${g.flip ? 1 : 0}`

export const SCENE_KINDS = ['help', 'hold', 'pat', 'toast', 'highFive'] as const
export type SceneKind = (typeof SCENE_KINDS)[number]
/** O que o painel de debug pode pedir: uma cena ou uma troca de lugar. */
export type Play = SceneKind | 'shuffle'

/** Distância entre os dois, em pixels de arte. Os desenhos de `sprites/scenes.ts` foram feitos para ela. */
export const SCENE_GAP: Record<SceneKind, number> = { help: 18, hold: 29, pat: 15, toast: 20, highFive: 16 }
const SCENE_ANIM: Record<SceneKind, AnimName> = {
  help: 'helping',
  hold: 'holding',
  pat: 'patting',
  toast: 'toasting',
  highFive: 'highFive'
}
/** O que o colega precisa estar fazendo: ajudar no notebook, segurar a bancada, consolar quem ficou tonto. */
const ANCHOR_STATE: Partial<Record<SceneKind, BuddyState>> = { help: 'typing', hold: 'hammering', pat: 'dizzy' }
/** Quanto a cena dura depois que os dois chegam. */
const SCENE_MS: Record<SceneKind, number> = { help: 9_000, hold: 8_000, pat: 6_000, toast: 6_000, highFive: 3_000 }
/** Se alguém não chegar (janela escondida, sem quadros), a cena acaba assim mesmo. */
const SCENE_TIMEOUT_MS = 25_000
/** Quem saiu de cena e não chegou na saída some depois disso. */
const LEAVE_TIMEOUT_MS = 20_000
/** Intervalo entre uma cena e outra, e entre trocas de lugar ("às vezes", não o tempo todo). */
const SCENE_PAUSE_MS: [number, number] = [20_000, 45_000]
const FIRST_SCENE_MS: [number, number] = [10_000, 20_000]
const SHUFFLE_PAUSE_MS: [number, number] = [35_000, 70_000]
/** Sem cena possível agora: tenta de novo daqui a pouco. */
const RETRY_MS = 5_000
/** Chance de um toca-aqui quando alguém termina (o Claude termina a toda hora). */
export const HIGH_FIVE_CHANCE = 0.5

/** Meia largura do corpo, em pixels de arte: o que nunca pode ficar em cima de outro. */
export const BODY_HALF = 6

/** Um trecho horizontal ocupado num chão. */
export interface Span {
  floor: Floor
  l: number
  r: number
}
export const overlaps = (a: Span, b: Span): boolean => a.floor === b.floor && a.l < b.r && b.l < a.r

type Bounds = { left: number; right: number }
const union = (names: AnimName[]): Bounds =>
  names.reduce((b, n) => ({ left: Math.min(b.left, ANIMATIONS[n].bounds!.left), right: Math.max(b.right, ANIMATIONS[n].bounds!.right) }), {
    left: 0,
    right: 0
  })
/** O espaço que qualquer trabalho ocupa: um ponto de trabalho fica reservado assim, troque a ferramenta que trocar. */
const WORK_BOUNDS = union([...BUDDY_STATES.filter((s) => s !== 'idle'), 'cheering'])
/** Quem descansa na cadeira também pode levantar ali para comemorar ou se alongar. */
const SEATED_BOUNDS = union(['idle', 'grab', 'standUp', 'gaming', 'cheering', 'stretching'])
const PERCH_BOUNDS = union(['perched', 'perchedGaming', 'perchedCheering', 'stretching'])

/** Na comemoração de um marco pequeno, quem trabalha só pula nos primeiros segundos (o trabalho continua). */
export const WORKER_CHEER_MS = 3_000
/** Quem fica parado pelo menos isso e volta a trabalhar começa a contar a hora de trabalho de novo. */
export const REST_RESET_MS = 10 * 60_000
/** Trabalhando há pelo menos isso, ele se alonga antes de sentar. */
export const STRETCH_AFTER_MS = 60 * 60_000
/** O aviso, o tonto e o prompt barrado pelo filtro vencem a festa. */
const NO_PARTY: readonly BuddyState[] = ['waving', 'dizzy', 'shredding']

/** Trecho ocupado por `bounds` com a origem em `x` (em pixels de arte vezes `unit`). */
export function spanAt(bounds: Bounds, spot: Spot, flip: boolean, unit: number): Span {
  const [l, r] = flip ? [-bounds.right, -bounds.left] : [bounds.left, bounds.right]
  return { floor: spot.floor, l: spot.x + l * unit, r: spot.x + r * unit }
}
export const goalSpan = (g: Goal, unit: number): Span => spanAt(ANIMATIONS[g.anim].bounds!, g.spot, g.flip, unit)
export const bodySpan = (spot: Spot, unit: number): Span => spanAt({ left: -BODY_HALF, right: BODY_HALF }, spot, false, unit)

/** O canto do card guardado para a webcam da reunião: ninguém para nem faz cena ali. */
export const reservedSpan = (card: Rect): Span => ({ floor: 'card', l: card.x, r: card.x + LEFT_RESERVE })

interface Member {
  state: BuddyState
  home: RestId | null
  /** Índice em `Places.work`. */
  desk: number | null
  /** Chegou depois do primeiro estado: entra andando pela direita. */
  enter: boolean
  /** Trabalhando desde (para o alongamento): o início da sessão ou a volta depois de 10 min parado. `null` = zerado. */
  activeSince: number | null
  /** Parado desde. */
  idleSince: number
}

/** Uma comemoração (marco do expediente ou reset da sessão). */
interface Party {
  level: ShowLevel
  started: number
  until: number
}

/** Um alongamento: vai até o lugar de descanso, alonga por `STRETCH_MS` depois de chegar e senta. */
interface Stretch {
  started: number
  /** Quando acaba; `null` até chegar. */
  until: number | null
}

interface Actor {
  slot: number
  /** `null` = continua no ponto de trabalho, fazendo o que fazia (é o colega que recebe ajuda). */
  goal: Goal | null
}

interface Scene {
  kind: SceneKind
  actors: Actor[]
  started: number
  /** Quando acaba; `null` até todos chegarem. */
  until: number | null
  arrived: Set<number>
}

/** Um bonequinho para desenhar. */
export interface Cast {
  slot: number
  goal: Goal
  /** Na primeira vez que aparece, vem andando de fora da janela. */
  enter: boolean
  leaving: boolean
}

export interface StageOptions {
  /** Pixels CSS por pixel de arte. */
  unit?: number
  rng?: () => number
}

/** O que a vida dos bonecos muda no palco. */
export interface LifeOptions {
  /** Alongar depois de 1 h de trabalho. */
  stretch: boolean
  /** Já passou da hora da cerveja: antes dela, nada de brinde (o toca-aqui fica no lugar). */
  beerTime: boolean
}

const sameRect = (a: Rect, b: Rect): boolean => a.x === b.x && a.y === b.y && a.w === b.w && a.h === b.h

export class Stage {
  private card: Rect = { x: 0, y: 0, w: 0, h: 0 }
  private maxBuddies = 3
  private places: Places = placesFor(this.card)
  private readonly members = new Map<number, Member>()
  /** Slot → quando saiu. Vai andando até a saída e some. */
  private readonly leaving = new Map<number, number>()
  private scene: Scene | null = null
  private party: Party | null = null
  /** Os pequenos já pararam de pular quem trabalha (passou `WORKER_CHEER_MS`). */
  private workersDone = false
  private readonly stretches = new Map<number, Stretch>()
  private life: LifeOptions = { stretch: false, beerTime: true }
  /** O último `now` recebido: a tabela de quem comemora depende dele. */
  private clock = 0
  private motion = true
  private started = false
  private nextSceneAt = Infinity
  private nextShuffleAt = Infinity
  private readonly unit: number
  private readonly rng: () => number
  /** Muda a cada novo plano: o React usa para redesenhar. */
  version = 0

  constructor({ unit = 3, rng = Math.random }: StageOptions = {}) {
    this.unit = unit
    this.rng = rng
  }

  /** Os lugares do card atual (cadeiras, pontos de trabalho, saída). */
  get where(): Places {
    return this.places
  }

  /**
   * As cadeiras para desenhar: a de sempre; a segunda com companhia; as extras quando há bonecos para elas (4, 5, 6) e
   * sempre que alguém está sentado numa (ninguém senta no ar).
   */
  chairs(): RestId[] {
    const count = this.members.size + this.leaving.size
    const byCount: Partial<Record<RestId, number>> = { chair: 1, chair2: 2, chair3: 4, chair4: 5, chair5: 6 }
    const sitting = new Set([...this.members.values()].map((m) => (m.state === 'idle' ? m.home : null)))
    return this.places.restIds.filter((id) => id !== 'perch' && (count >= (byCount[id] ?? Infinity) || sitting.has(id)))
  }

  /** Trocou o card (modo compacto) ou o máximo de bonecos: os lugares mudam na hora e a cena em andamento acaba. */
  setCard(card: Rect, now: number, maxBuddies = this.maxBuddies): void {
    if (sameRect(card, this.card) && maxBuddies === this.maxBuddies) return
    this.card = card
    this.maxBuddies = maxBuddies
    this.places = placesFor(card, maxBuddies)
    this.endScene(now)
    this.assign()
    this.version++
  }

  /** Com movimento reduzido (e sem "Forçar animações"), nada de cenas, trocas de lugar, comemorações nem alongamentos. */
  setMotion(motion: boolean, now: number): void {
    if (motion === this.motion) return
    this.motion = motion
    if (!motion) {
      this.endScene(now)
      this.party = null
      this.stretches.clear()
    }
    this.assign()
    this.version++
  }

  /** Alongamento ligado ou não, e se já é hora da cerveja (antes dela, o brinde vira toca-aqui). */
  setLife(life: LifeOptions): void {
    if (life.stretch === this.life.stretch && life.beerTime === this.life.beerTime) return
    this.life = { ...life }
    if (!life.stretch && this.stretches.size > 0) {
      this.stretches.clear()
      this.version++
    }
  }

  /**
   * Comemoração: cada um onde está, sem andar (veja `goalOf`). Cancela a cena em andamento e nenhuma começa enquanto ela
   * durar. Um show maior substitui o atual; um menor é ignorado. Com movimento reduzido, não acontece.
   */
  celebrate(level: ShowLevel, now: number, ms = SHOW_MS[level]): boolean {
    this.clock = now
    if (!this.motion) return false
    if (this.party && now < this.party.until && SHOW_RANK[level] <= SHOW_RANK[this.party.level]) return false
    this.endScene(now)
    this.party = { level, started: now, until: now + ms }
    this.workersDone = false
    this.assign()
    this.version++
    return true
  }

  /** A comemoração em andamento, para os testes e o debug. */
  get celebrating(): ShowLevel | null {
    return this.party?.level ?? null
  }

  /** Painel de debug: o boneco `slot` se alonga agora (se estiver parado). */
  stretchNow(slot: number, now: number): boolean {
    this.clock = now
    const m = this.members.get(slot)
    if (!m || m.state !== 'idle' || !this.motion) return false
    this.stretches.set(slot, { started: now, until: null })
    this.version++
    return true
  }

  setCrew(crew: readonly CrewMember[], now: number): void {
    this.clock = now
    const first = !this.started
    this.started = true
    const seen = new Set<number>()
    const finished: number[] = []
    const dizzy: number[] = []
    for (const { slot, state } of crew) {
      seen.add(slot)
      this.leaving.delete(slot)
      const m = this.members.get(slot)
      if (!m) {
        this.members.set(slot, { state, home: null, desk: null, enter: !first, activeSince: now, idleSince: now })
        continue
      }
      // Um evento no meio do alongamento o cancela: o trabalho vem antes.
      if (state !== 'idle') this.stretches.delete(slot)
      if (m.state === 'idle' && state !== 'idle' && (m.activeSince === null || now - m.idleSince >= REST_RESET_MS)) m.activeSince = now
      if (m.state !== 'idle' && state === 'idle') {
        m.idleSince = now
        // Uma hora de trabalho: alonga uma vez antes de sentar, e a conta zera.
        if (this.life.stretch && this.motion && m.activeSince !== null && now - m.activeSince >= STRETCH_AFTER_MS) {
          this.stretches.set(slot, { started: now, until: null })
          m.activeSince = null
        } else finished.push(slot)
      }
      if (m.state !== 'dizzy' && state === 'dizzy') dizzy.push(slot)
      m.state = state
    }
    for (const slot of [...this.members.keys()]) {
      if (seen.has(slot)) continue
      this.members.delete(slot)
      this.stretches.delete(slot)
      this.leaving.set(slot, now)
    }
    if (first) {
      this.nextSceneAt = now + this.between(FIRST_SCENE_MS)
      this.nextShuffleAt = now + this.between(SHUFFLE_PAUSE_MS)
    }
    if (this.scene && !this.sceneValid(this.scene)) this.endScene(now)
    // Antes de liberar o ponto de trabalho de quem terminou: o toca-aqui é lá mesmo. Na festa, nenhuma cena começa.
    if (!this.scene && !this.party && this.lively()) {
      for (const slot of dizzy) if (this.startScene('pat', now, slot)) break
      for (const slot of finished) if (!this.scene && this.rng() < HIGH_FIVE_CHANCE) this.startScene('highFive', now, slot)
    }
    this.assign()
    this.version++
  }

  /** Avança o relógio: fim de cena, troca de lugar, cena nova. Devolve se algo mudou. */
  tick(now: number): boolean {
    this.clock = now
    let changed = false
    for (const [slot, st] of this.stretches) {
      if ((st.until !== null && now >= st.until) || now - st.started >= SCENE_TIMEOUT_MS) {
        this.stretches.delete(slot)
        changed = true
      }
    }
    const party = this.party
    if (party && now >= party.until) {
      this.party = null
      changed = true
      // Fim do expediente: com dois parados, um brinde na hora (antes da cerveja, um toca-aqui).
      if (party.level === 'finale' && this.lively() && this.free([]).length >= 2) {
        this.endScene(now)
        this.startScene(this.life.beerTime ? 'toast' : 'highFive', now)
      }
    } else if (party && party.level !== 'finale' && !this.workersDone && now - party.started >= WORKER_CHEER_MS) {
      this.workersDone = true
      changed = true
    }
    for (const [slot, since] of this.leaving) {
      if (now - since < LEAVE_TIMEOUT_MS) continue
      this.leaving.delete(slot)
      changed = true
    }
    const s = this.scene
    if (s && ((s.until !== null && now >= s.until) || now - s.started >= SCENE_TIMEOUT_MS)) {
      this.endScene(now)
      changed = true
    }
    if (!this.scene && !this.party && this.motion && this.members.size > 0) {
      if (now >= this.nextShuffleAt) {
        this.nextShuffleAt = now + this.between(SHUFFLE_PAUSE_MS)
        changed = this.shuffle() || changed
      } else if (now >= this.nextSceneAt && this.lively()) {
        // O brinde é de cerveja: de manhã (videogame), não.
        const kinds = this.shuffled<SceneKind>(this.life.beerTime ? ['help', 'hold', 'toast'] : ['help', 'hold'])
        if (kinds.some((k) => this.startScene(k, now))) changed = true
        else this.nextSceneAt = now + RETRY_MS
      }
    }
    if (changed) {
      this.assign()
      this.version++
    }
    return changed
  }

  /** O boneco `slot` chegou no objetivo `key` (vem do loop de desenho). */
  arrived(slot: number, key: string, now: number): void {
    if (this.leaving.has(slot)) {
      if (key !== goalKey(this.exitGoal())) return
      this.leaving.delete(slot)
      this.version++
      return
    }
    this.clock = now
    const m = this.members.get(slot)
    if (!m) return
    m.enter = false
    const st = this.stretches.get(slot)
    if (st && st.until === null && key === goalKey(this.goalOf(slot, m))) {
      st.until = now + STRETCH_MS
      return
    }
    const s = this.scene
    const actor = s?.actors.find((a) => a.slot === slot)
    if (!s || !actor || s.until !== null || !actor.goal || key !== goalKey(actor.goal)) return
    s.arrived.add(slot)
    if (s.actors.every((a) => s.arrived.has(a.slot))) {
      s.until = now + SCENE_MS[s.kind]
      this.version++
    }
  }

  /** Painel de debug: começa uma cena (se der) ou troca alguém de lugar agora. */
  play(what: Play, now: number): boolean {
    this.clock = now
    let ok: boolean
    if (what === 'shuffle') ok = this.shuffle()
    else {
      this.endScene(now)
      ok = this.startScene(what, now)
    }
    if (ok) {
      this.assign()
      this.version++
    }
    return ok
  }

  /** O que desenhar: cada boneco com o objetivo dele, em ordem de slot (quem sai inclusive). */
  cast(): Cast[] {
    const out: Cast[] = []
    for (const [slot, m] of this.members) out.push({ slot, goal: this.goalOf(slot, m), enter: m.enter, leaving: false })
    for (const slot of this.leaving.keys()) out.push({ slot, goal: this.exitGoal(), enter: false, leaving: true })
    return out.sort((a, b) => a.slot - b.slot)
  }

  /** A cena em andamento, para os testes e o debug. */
  get current(): { kind: SceneKind; actors: number[] } | null {
    return this.scene ? { kind: this.scene.kind, actors: this.scene.actors.map((a) => a.slot) } : null
  }

  // ---------- lugares ----------

  private exitGoal(): Goal {
    return { spot: this.places.exit, anim: 'walk', flip: false, sync: false }
  }

  private goalOf(slot: number, m: Member): Goal {
    const actor = this.scene?.actors.find((a) => a.slot === slot)
    if (actor?.goal) return actor.goal
    const cheer = this.cheers(m)
    if (m.state !== 'idle' && m.desk !== null) {
      const spot = this.places.work[m.desk]
      // No ponto de trabalho, os objetos do trabalho somem durante o pulo; todos pulam juntos.
      return cheer ? { spot, anim: 'cheering', flip: false, sync: true } : { spot, anim: m.state, flip: false, sync: false }
    }
    const home = m.home ?? 'chair'
    const spot = this.places.rest[home]
    const flip = flippedRest(home)
    if (cheer) return { spot, anim: home === 'perch' ? 'perchedCheering' : 'cheering', flip, sync: true }
    if (this.stretches.has(slot)) return { spot, anim: 'stretching', flip, sync: false }
    return { spot, anim: home === 'perch' ? 'perched' : 'idle', flip, sync: false }
  }

  /**
   * A tabela de quem comemora: parado, o show inteiro; trabalhando, só os 3 primeiros segundos (no `finale`, o show
   * inteiro); com o aviso ou tonto, nunca. Quem está saindo nem é membro.
   */
  private cheers(m: Member): boolean {
    const p = this.party
    if (!p || this.clock >= p.until || NO_PARTY.includes(m.state)) return false
    return m.state === 'idle' || p.level === 'finale' || this.clock - p.started < WORKER_CHEER_MS
  }

  /**
   * Lugares de descanso que valem agora. Sozinho, a cadeira de sempre e a beirada do card (a segunda cadeira só aparece
   * com companhia): de vez em quando ele levanta e vai sentar na beirada, e depois volta.
   */
  private restIds(): readonly RestId[] {
    return this.members.size >= 2 ? this.places.restIds : ['chair', 'perch']
  }

  private deskSpan(i: number): Span {
    return spanAt(WORK_BOUNDS, this.places.work[i], false, this.unit)
  }

  private homeSpan(id: RestId): Span {
    if (id === 'perch') return spanAt(PERCH_BOUNDS, this.places.rest.perch, false, this.unit)
    return spanAt(SEATED_BOUNDS, this.places.rest[id], flippedRest(id), this.unit)
  }

  private actorGoals(): Map<number, Goal> {
    const out = new Map<number, Goal>()
    for (const a of this.scene?.actors ?? []) if (a.goal) out.set(a.slot, a.goal)
    return out
  }

  /**
   * Distribui pontos de trabalho e de descanso, mantendo cada um onde estava sempre que possível.
   * Os pontos de trabalho foram espaçados para nunca se encostarem; o que pode bater é a beirada do card com o ponto
   * de trabalho mais à esquerda, a webcam e quem está numa cena.
   */
  private assign(): void {
    const actors = this.actorGoals()
    const taken: Span[] = [reservedSpan(this.card), ...[...actors.values()].map((g) => goalSpan(g, this.unit))]
    const fits = (span: Span): boolean => !taken.some((t) => overlaps(span, t))
    const sorted = [...this.members].sort(([a], [b]) => a - b)
    const workers = sorted.filter(([slot, m]) => !actors.has(slot) && m.state !== 'idle').map(([, m]) => m)
    const resters = sorted.filter(([slot, m]) => !actors.has(slot) && m.state === 'idle').map(([, m]) => m)

    // Quem recebe ajuda fica onde está: o parceiro chega perto de propósito.
    const anchors = new Set(this.scene?.actors.filter((a) => !a.goal).map((a) => this.members.get(a.slot)))
    const desks = new Set<number>()
    for (const w of workers) {
      const keep = w.desk !== null && w.desk < this.places.work.length && !desks.has(w.desk)
      if (keep && (anchors.has(w) || fits(this.deskSpan(w.desk!)))) desks.add(w.desk!)
      else w.desk = null
    }
    for (const w of workers) {
      if (w.desk !== null) continue
      const free = this.places.work.findIndex((_, i) => !desks.has(i) && fits(this.deskSpan(i)))
      if (free < 0 && this.scene) {
        // A cena tomou o lugar de quem precisa trabalhar: a cena acaba.
        this.scene = null
        return this.assign()
      }
      w.desk = free >= 0 ? free : this.places.work.findIndex((_, i) => !desks.has(i))
      desks.add(w.desk)
    }
    for (const i of desks) taken.push(this.deskSpan(i))

    const homes = new Set<RestId>()
    // Quem está numa cena volta para a mesma cadeira depois.
    for (const slot of actors.keys()) {
      const home = this.members.get(slot)?.home
      if (home) homes.add(home)
    }
    const ids = this.restIds()
    for (const r of resters) {
      r.desk = null
      if (r.home && ids.includes(r.home) && !homes.has(r.home) && fits(this.homeSpan(r.home))) homes.add(r.home)
      else r.home = null
    }
    for (const r of resters) {
      if (r.home) continue
      r.home = ids.find((id) => !homes.has(id) && fits(this.homeSpan(id))) ?? ids.find((id) => !homes.has(id)) ?? 'chair'
      homes.add(r.home)
    }
  }

  // ---------- cenas ----------

  /** Cenas precisam de dois. Trocar de lugar, não: sozinho ele também anda de vez em quando. */
  private lively(): boolean {
    return this.motion && this.members.size >= 2
  }

  private between([a, b]: [number, number]): number {
    return a + this.rng() * (b - a)
  }

  private shuffled<T>(items: T[]): T[] {
    const out = [...items]
    for (let i = out.length - 1; i > 0; i--) {
      const j = Math.floor(this.rng() * (i + 1))
      ;[out[i], out[j]] = [out[j], out[i]]
    }
    return out
  }

  private endScene(now: number): void {
    if (!this.scene) return
    this.scene = null
    this.nextSceneAt = now + this.between(SCENE_PAUSE_MS)
  }

  private sceneValid(s: Scene): boolean {
    if (!s.actors.every((a) => this.members.has(a.slot))) return false
    const [anchor, ...rest] = s.actors.map((a) => this.members.get(a.slot)!.state)
    const need = ANCHOR_STATE[s.kind]
    if (need) return anchor === need && rest.every((st) => st === 'idle')
    return anchor === 'idle' && rest.every((st) => st === 'idle')
  }

  /** Espaço que o objetivo ocupa, se couber: dentro do chão, fora da webcam e longe de quem não está na cena. */
  private fitsScene(goal: Goal, exclude: number[]): boolean {
    const span = goalSpan(goal, this.unit)
    const { card } = this
    const inside =
      goal.spot.floor === 'card'
        ? goal.spot.x >= card.x + 8 && goal.spot.x <= card.x + card.w - 8 && span.r <= this.places.width
        : span.l >= card.x + card.w && span.r <= this.places.width
    if (!inside || overlaps(span, reservedSpan(card))) return false
    for (const [slot, m] of this.members) {
      if (exclude.includes(slot)) continue
      const other = this.actorGoals().get(slot)
      let occupied: Span
      if (other) occupied = goalSpan(other, this.unit)
      else if (m.state !== 'idle' && m.desk !== null) occupied = this.deskSpan(m.desk)
      else occupied = this.homeSpan(m.home ?? 'chair')
      if (overlaps(span, occupied)) return false
    }
    return true
  }

  /** Onde o boneco está (ou para onde vai). */
  private xOf(slot: number): number {
    return this.goalOf(slot, this.members.get(slot)!).spot.x
  }

  /** Distância até `spot`, com um custo extra para trocar de chão: para escolher o parceiro mais perto. */
  private distance(slot: number, spot: Spot): number {
    const at = this.goalOf(slot, this.members.get(slot)!).spot
    return Math.abs(at.x - spot.x) + (at.floor === spot.floor ? 0 : 200)
  }

  private free(exclude: number[]): number[] {
    return [...this.members].filter(([slot, m]) => m.state === 'idle' && !exclude.includes(slot)).map(([slot]) => slot)
  }

  private startScene(kind: SceneKind, now: number, anchor?: number): boolean {
    const actors = ANCHOR_STATE[kind] ? this.planHelp(kind, anchor) : anchor !== undefined ? this.planFinish(kind, anchor) : this.planMeet(kind)
    if (!actors) return false
    // Quem fica no próprio lugar (o colega trabalhando) já chegou.
    const arrived = new Set(actors.filter((a) => !a.goal).map((a) => a.slot))
    this.scene = { kind, actors, started: now, until: null, arrived }
    this.nextSceneAt = Infinity
    return true
  }

  /** Ajudar, segurar ou consolar: o colega fica no ponto de trabalho e o parceiro vai até o lado dele. */
  private planHelp(kind: SceneKind, anchor?: number): Actor[] | null {
    const need = ANCHOR_STATE[kind]!
    const anchors =
      anchor !== undefined
        ? [anchor]
        : this.shuffled([...this.members].filter(([, m]) => m.state === need && m.desk !== null).map(([slot]) => slot))
    for (const a of anchors) {
      const m = this.members.get(a)
      if (!m || m.state !== need || m.desk === null) continue
      const at = this.places.work[m.desk]
      // A bancada fica à direita de quem martela: quem segura vai sempre para lá.
      const sides = kind === 'hold' ? [1] : this.shuffled([1, -1])
      const partners = this.free([a]).sort((p, q) => this.distance(p, at) - this.distance(q, at))
      for (const p of partners) {
        for (const side of sides) {
          const goal: Goal = {
            spot: { x: at.x + side * SCENE_GAP[kind] * this.unit, floor: at.floor },
            anim: SCENE_ANIM[kind],
            flip: side > 0,
            sync: false
          }
          if (this.fitsScene(goal, [a, p])) return [{ slot: a, goal: null }, { slot: p, goal }]
        }
      }
    }
    return null
  }

  /** Toca-aqui de quem acabou de terminar: ele fica onde trabalhava e o outro vem até ele. */
  private planFinish(kind: SceneKind, anchor: number): Actor[] | null {
    const m = this.members.get(anchor)
    if (!m || m.desk === null) return null
    const at = this.places.work[m.desk]
    const gap = SCENE_GAP[kind] * this.unit
    for (const p of this.free([anchor]).sort((p, q) => this.distance(p, at) - this.distance(q, at))) {
      for (const side of this.shuffled([1, -1])) {
        const mine: Goal = { spot: at, anim: SCENE_ANIM[kind], flip: side < 0, sync: true }
        const theirs: Goal = { spot: { x: at.x + side * gap, floor: at.floor }, anim: SCENE_ANIM[kind], flip: side > 0, sync: true }
        if (this.fitsScene(mine, [anchor, p]) && this.fitsScene(theirs, [anchor, p])) {
          return [
            { slot: anchor, goal: mine },
            { slot: p, goal: theirs }
          ]
        }
      }
    }
    return null
  }

  /** Brinde (ou toca-aqui pedido no debug): dois que estão parados se encontram num ponto livre. */
  private planMeet(kind: SceneKind): Actor[] | null {
    const free = this.shuffled(this.free([]))
    const half = (SCENE_GAP[kind] / 2) * this.unit
    for (let i = 0; i < free.length; i++) {
      for (let j = i + 1; j < free.length; j++) {
        const pair = [free[i], free[j]]
        const meets = [...this.places.meet].sort(
          (s, t) => this.distance(pair[0], s) + this.distance(pair[1], s) - this.distance(pair[0], t) - this.distance(pair[1], t)
        )
        for (const at of meets) {
          // Quem está mais à esquerda fica à esquerda, para ninguém cruzar o outro à toa.
          const [left, right] = this.xOf(pair[0]) <= this.xOf(pair[1]) ? pair : [pair[1], pair[0]]
          const l: Goal = { spot: { x: at.x - half, floor: at.floor }, anim: SCENE_ANIM[kind], flip: false, sync: true }
          const r: Goal = { spot: { x: at.x + half, floor: at.floor }, anim: SCENE_ANIM[kind], flip: true, sync: true }
          if (this.fitsScene(l, pair) && this.fitsScene(r, pair)) {
            return [
              { slot: left, goal: l },
              { slot: right, goal: r }
            ]
          }
        }
      }
    }
    return null
  }

  // ---------- troca de lugar ----------

  /** Muda um boneco de lugar: um parado vai para outro lugar livre, ou dois trocam entre si. */
  private shuffle(): boolean {
    const actors = this.actorGoals()
    const sorted = [...this.members].filter(([slot]) => !actors.has(slot)).map(([, m]) => m)
    const resters = sorted.filter((m) => m.state === 'idle')
    const workers = sorted.filter((m) => m.state !== 'idle')
    const deskSpans = workers.flatMap((w) => (w.desk === null ? [] : [this.deskSpan(w.desk)]))
    const homeFree = (id: RestId): boolean =>
      !resters.some((r) => r.home === id) && !deskSpans.some((s) => overlaps(s, this.homeSpan(id)))
    const moves: (() => void)[] = []
    for (const r of resters) for (const id of this.restIds()) if (homeFree(id)) moves.push(() => (r.home = id))
    for (let i = 0; i < resters.length; i++) {
      for (let j = i + 1; j < resters.length; j++) {
        const [a, b] = [resters[i], resters[j]]
        moves.push(() => ([a.home, b.home] = [b.home, a.home]))
      }
    }
    const used = new Set(workers.map((w) => w.desk))
    for (const w of workers) {
      this.places.work.forEach((_, i) => {
        if (used.has(i)) return
        // O ponto da esquerda pode tomar a beirada de quem está sentado lá.
        if (resters.some((r) => r.home && overlaps(this.deskSpan(i), this.homeSpan(r.home)))) return
        moves.push(() => (w.desk = i))
      })
    }
    for (let i = 0; i < workers.length; i++) {
      for (let j = i + 1; j < workers.length; j++) {
        const [a, b] = [workers[i], workers[j]]
        moves.push(() => ([a.desk, b.desk] = [b.desk, a.desk]))
      }
    }
    if (moves.length === 0) return false
    moves[Math.floor(this.rng() * moves.length)]()
    return true
  }
}
