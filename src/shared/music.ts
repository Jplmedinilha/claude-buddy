import type { MediaStatus, MusicState } from './types'

/** Tempo sem música até ele tirar o fone: trocar de faixa ou pausar rápido não faz piscar. */
export const HEADPHONES_GRACE_MS = 5_000

const STATUSES: readonly MediaStatus[] = ['playing', 'paused', 'none']

/** Uma linha do watcher do Windows; qualquer outra coisa (erro, lixo) vira `null`. */
export function parseMediaLine(line: string): MediaStatus | null {
  const s = line.trim()
  return (STATUSES as readonly string[]).includes(s) ? (s as MediaStatus) : null
}

/** Decide se ele dança e se está de fone a partir do status do Spotify. */
export class MusicTracker {
  private playing = false
  private lastPlayingAt = -Infinity

  set(status: MediaStatus, now: number): void {
    if (this.playing || status === 'playing') this.lastPlayingAt = now
    this.playing = status === 'playing'
  }

  reset(): void {
    this.playing = false
    this.lastPlayingAt = -Infinity
  }

  state(now: number): MusicState {
    return { playing: this.playing, headphones: this.playing || now - this.lastPlayingAt < HEADPHONES_GRACE_MS }
  }
}
