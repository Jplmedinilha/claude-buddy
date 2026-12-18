// Desenho de um quadro do boneco com o que vai por cima (fone ou headset, dança, notinha, chapéu de festa, suor, cansaço,
// cochilo, coração, roupa da festa). Usado pelo boneco do palco (`Buddy`) e pelos da faixa da barra de tarefas (`TaskbarStrip`).
import type { FestiveKind } from '../../../shared/festive'
import { overlayFor } from '../../../shared/meeting'
import type { Mood } from '../../../shared/mood'
import type { MeetingState, MusicState } from '../../../shared/types'
import type { AnimName } from '.'
import { paint, type Layer } from './draw'
import { drawHeadset, gearFor, gearPose, type Gear } from './headset'
import { heart } from './heart'
import { drawMusic, grooveOffset, NO_GROOVE, noteAt, type PhonesPose } from './music'
import { closedEyes, zzz, zzzFrame } from './nap'
import { OUTFITS, outfitBody, outfitHat } from './outfits'
import { PARTY_HAT, partyHat } from './party'
import { panicShake, sweatDrops, sweatFrame } from './sweat'
import { eyeBags, headlamp, yawnMouth, yawning } from './tired'
import type { Animation } from './types'

/** O acessório na cabeça e em que ponto da troca ele está. */
export type GearPose = { gear: Gear | null; pose: PhonesPose }

/** Fone ou headset de um boneco: lembra o que ele usava, para animar a troca (um sobe antes de o outro descer). */
export class GearTrack {
  private known = false
  private from: Gear | null = null
  private to: Gear | null = null
  private at = -Infinity

  /** O acessório em `t`. Até o main mandar música e reunião, nada anima: abriu tocando ou em reunião = já na cabeça. */
  pose(music: MusicState | null, meeting: MeetingState | null, t: number): GearPose {
    const wear = gearFor(overlayFor(music, meeting))
    if (wear !== this.to) {
      this.from = this.known ? this.to : null
      this.at = this.known ? t : -Infinity
      this.to = wear
    }
    this.known = music !== null && meeting !== null
    return gearPose(this.from, this.to, this.at, t)
  }
}

/** O que a vida do boneco põe por cima do quadro agora (veja `lookAt`). */
export interface Vibe {
  /** Chapéu de festa (sexta-feira). */
  party: boolean
  /** A roupa da festa da época: no lugar do chapéu de festa. */
  costume: FestiveKind | null
  /** Suor e pânico pelo uso (já `calm` com o suor desligado). */
  mood: Mood
  /** Hora extra com evento nos últimos 10 min: olheiras e bocejo. */
  tired: boolean
  /** Hora extra de noite (19h às 6h): lanterna na fita do chapéu. */
  headlamp: boolean
  /** Dormindo na cadeira: olhos fechados e "z". */
  asleep: boolean
  /** Até quando (`t` do rAF) o coração do clique aparece. */
  heartUntil: number
  /** O slot: a fase do bocejo (eles não bocejam juntos). */
  slot: number
}

export const NO_VIBE: Vibe = { party: false, costume: null, mood: 'calm', tired: false, headlamp: false, asleep: false, heartUntil: 0, slot: 0 }

/** Onde ele não boceja: o aviso e o tonto ficam claros, e andando, pulando ou se alongando a boca está ocupada. */
const NO_YAWN: readonly AnimName[] = ['waving', 'dizzy', 'walk', 'standUp', 'grab', 'cheering', 'perchedCheering', 'stretching']

/** As camadas da vida que valem neste quadro (cada uma anima a no máximo 4 fps). */
interface Extras {
  party: boolean
  costume: FestiveKind | null
  sweat: number | null
  panic: boolean
  bags: boolean
  yawn: boolean
  lamp: boolean
  asleep: boolean
  z: number | null
  heart: boolean
}

/** Tudo o que muda o desenho de um quadro. `key` muda junto: só redesenha quando ela muda. */
export interface Look {
  frame: number
  gear: GearPose
  groove: { dx: number; dy: number }
  note: { x: number; y: number } | null
  extras: Extras
  key: string
}

/**
 * Como o boneco aparece em `t`. Só dança com o fone de música: em reunião (ou trocando um pelo outro) fica parado. As
 * camadas da vida (`vibe`) mudam no máximo 4 vezes por segundo, então a `key` (e o redesenho) acompanha esse ritmo.
 */
export function lookAt(
  name: AnimName,
  frame: number,
  gear: GearPose,
  music: MusicState | null,
  still: boolean,
  t: number,
  vibe: Vibe = NO_VIBE
): Look {
  const grooving = gear.gear === 'phones' && !!music?.playing && !still && !NO_GROOVE.includes(name)
  // Cópia: o balanço vem de uma tabela fixa, e o tremor se soma a ele.
  const groove = grooving ? { ...grooveOffset(t) } : { dx: 0, dy: 0 }
  const note = grooving ? noteAt(t) : null
  const sweating = vibe.mood !== 'calm'
  const panic = vibe.mood === 'panic'
  // O tremor do pânico se soma ao balanço da música (sem tremor com movimento reduzido).
  if (panic && !still) groove.dx += panicShake(t)
  const extras: Extras = {
    // Com a roupa, o chapéu de festa fica de fora: os dois disputam a cabeça.
    party: vibe.party && !vibe.costume,
    costume: vibe.costume,
    sweat: sweating ? (still ? 0 : sweatFrame(t)) : null,
    panic,
    bags: vibe.tired,
    yawn: vibe.tired && !vibe.asleep && !still && !NO_YAWN.includes(name) && yawning(t, vibe.slot),
    lamp: vibe.headlamp,
    asleep: vibe.asleep,
    z: vibe.asleep && !still ? zzzFrame(t) : null,
    heart: t < vibe.heartUntil
  }
  const e = extras
  const key =
    `${name}:${frame}:${gear.gear}:${gear.pose}:${groove.dx},${groove.dy}:${note?.x},${note?.y}` +
    `:${+e.party}${e.sweat ?? '-'}${+e.panic}${+e.bags}${+e.yawn}${+e.lamp}${+e.asleep}${e.z ?? '-'}${+e.heart}:${e.costume ?? '-'}`
  return { frame, gear, groove, note, extras, key }
}

/** As camadas da vida de um quadro, na ordem do desenho, separadas pelo que fica embaixo e em cima do fone/headset. */
export function vibeLayers(
  head: { x: number; y: number },
  e: Extras
): { eyes: Layer[]; face: Layer[]; top: Layer[]; above: Layer[] } {
  // Os olhos fechados cobrem os óculos (que `covers` trataria como objeto): vão sem passar por trás de nada. Ele só
  // dorme na cadeira, onde nada fica na frente do rosto.
  const eyes: Layer[] = e.asleep ? [closedEyes(head)] : []
  const face: Layer[] = []
  // A roupa do peito vai primeiro: passa por trás do que ele segura.
  if (e.costume) face.push(outfitBody(head, e.costume))
  if (e.bags) face.push(...eyeBags(head))
  if (e.yawn) face.push(yawnMouth(head))
  if (e.sweat !== null) face.push(...sweatDrops(head, e.sweat, e.panic))
  const top: Layer[] = []
  if (e.costume) top.push(outfitHat(head, e.costume))
  if (e.party) top.push(partyHat(head))
  if (e.lamp) top.push(headlamp(head))
  const above: Layer[] = []
  if (e.z !== null) above.push(zzz(head, e.z))
  // O coração fica uma linha acima do que cobre a cabeça: a roupa, o chapéu de festa ou nada.
  if (e.heart) above.push(heart(head, e.costume ? OUTFITS[e.costume].up : e.party ? PARTY_HAT.length : 0))
  return { eyes, face, top, above }
}

/**
 * Limpa o canvas e desenha o quadro com `px` pixels de tela por pixel de arte. `backdrop` (ex.: a cadeira de praia) vai
 * atrás e não dança junto.
 */
export function paintLook(
  ctx: CanvasRenderingContext2D,
  px: number,
  anim: Animation,
  look: Look,
  tint: number,
  backdrop?: Animation
): void {
  ctx.setTransform(1, 0, 0, 1, 0, 0)
  ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height)
  ctx.imageSmoothingEnabled = false
  if (backdrop) {
    ctx.setTransform(px, 0, 0, px, 0, 0)
    backdrop.draw(ctx, 0)
  }
  ctx.setTransform(px, 0, 0, px, look.groove.dx * px, look.groove.dy * px)
  anim.draw(ctx, look.frame, tint)
  const head = anim.head?.(look.frame) ?? null
  if (!head) return
  const covered = (x: number, y: number): boolean => anim.covers?.(look.frame, x, y) ?? false
  // Ordem, de baixo para cima: corpo; olheiras, bocejo e olhos fechados; suor; fone ou headset; roupa da festa ou chapéu
  // de festa; lanterna; "z" e coração. O que fica no rosto passa por trás do que ele segura na frente (livro, notebook).
  const { eyes, face, top, above } = vibeLayers(head, look.extras)
  for (const l of eyes) paint(ctx, l, tint)
  for (const l of face) paint(ctx, l, tint, covered)
  drawMusic(ctx, head, look.gear.gear === 'phones' ? look.gear.pose : 'off', look.note)
  if (look.gear.gear === 'headset') drawHeadset(ctx, head, look.gear.pose, covered)
  for (const l of [...top, ...above]) paint(ctx, l, tint)
}
