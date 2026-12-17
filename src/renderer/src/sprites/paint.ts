// Desenho de um quadro do boneco com o que vai por cima (fone ou headset, dança, notinha). Usado pelo boneco do palco
// (`Buddy`) e pelos da faixa da barra de tarefas (`TaskbarStrip`).
import { overlayFor } from '../../../shared/meeting'
import type { MeetingState, MusicState } from '../../../shared/types'
import type { AnimName } from '.'
import { drawHeadset, gearFor, gearPose, type Gear } from './headset'
import { drawMusic, grooveOffset, NO_GROOVE, noteAt, type PhonesPose } from './music'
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

/** Tudo o que muda o desenho de um quadro. `key` muda junto: só redesenha quando ela muda. */
export interface Look {
  frame: number
  gear: GearPose
  groove: { dx: number; dy: number }
  note: { x: number; y: number } | null
  key: string
}

/** Como o boneco aparece em `t`. Só dança com o fone de música: em reunião (ou trocando um pelo outro) fica parado. */
export function lookAt(name: AnimName, frame: number, gear: GearPose, music: MusicState | null, still: boolean, t: number): Look {
  const grooving = gear.gear === 'phones' && !!music?.playing && !still && !NO_GROOVE.includes(name)
  const groove = grooving ? grooveOffset(t) : { dx: 0, dy: 0 }
  const note = grooving ? noteAt(t) : null
  const key = `${name}:${frame}:${gear.gear}:${gear.pose}:${groove.dx},${groove.dy}:${note?.x},${note?.y}`
  return { frame, gear, groove, note, key }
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
  drawMusic(ctx, head, look.gear.gear === 'phones' ? look.gear.pose : 'off', look.note)
  if (look.gear.gear === 'headset') drawHeadset(ctx, head, look.gear.pose, (x, y) => anim.covers?.(look.frame, x, y) ?? false)
}
