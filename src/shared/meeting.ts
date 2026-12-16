import type { MeetingReading, MeetingState, MusicState } from './types'

/**
 * Tempo com o microfone e a câmera fechados até ele sair da reunião: sair de uma chamada e entrar na próxima,
 * ou o Teams reabrir o dispositivo, não faz o headset e a webcam piscarem.
 */
export const MEETING_GRACE_MS = 5_000

const LINE = /^meeting ([01]) ([01])$/

/** Uma linha `meeting <mic> <cam>` do watcher do Windows; qualquer outra coisa vira `null`. */
export function parseMeetingLine(line: string): MeetingReading | null {
  const m = LINE.exec(line.trim())
  return m ? { mic: m[1] === '1', cam: m[2] === '1' } : null
}

/**
 * Decide se ele está em reunião a partir do microfone e da câmera do Teams. Basta um dos dois aberto: a câmera
 * sozinha cobre o caso de o Teams fechar o microfone no mudo. Entrar é na hora; sair, só depois de `MEETING_GRACE_MS`.
 */
export class MeetingTracker {
  private open = false
  private camera = false
  private lastOpenAt = -Infinity

  set(r: MeetingReading, now: number): void {
    const open = r.mic || r.cam
    if (this.open || open) this.lastOpenAt = now
    this.open = open
    this.camera = r.cam
  }

  reset(): void {
    this.open = false
    this.camera = false
    this.lastOpenAt = -Infinity
  }

  state(now: number): MeetingState {
    const inMeeting = this.open || now - this.lastOpenAt < MEETING_GRACE_MS
    // A câmera não tem tolerância: fechou, o obturador fecha na hora.
    return { inMeeting, camera: inMeeting && this.camera }
  }
}

/** Qual camada vai por cima dos bonecos. Nunca as duas: em reunião não há fone de música, dança nem notinhas. */
export type Overlay = 'meeting' | 'music' | 'none'

/** Reunião vence a música. `null` = o main ainda não mandou. */
export function overlayFor(music: MusicState | null, meeting: MeetingState | null): Overlay {
  if (meeting?.inMeeting) return 'meeting'
  if (music?.headphones) return 'music'
  return 'none'
}
