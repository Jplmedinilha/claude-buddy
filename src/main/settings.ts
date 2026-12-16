import { app } from 'electron'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

export interface Settings {
  x?: number
  y?: number
  locked: boolean
  clickThrough: boolean
  opacity: number
  /** Anda e pula mesmo com os efeitos de animação do Windows desligados. */
  forceMotion: boolean
  /** Põe fone e dança quando o Spotify está tocando. */
  music: boolean
  /** Luz "no ar", headset e webcam quando o Teams está em reunião. */
  meeting: boolean
  /** Só o card: sem bonequinho, cadeira e cooler. */
  hideBuddy: boolean
  /** Card pequeno, só com as barras. */
  compact: boolean
}

const DEFAULTS: Settings = { locked: false, clickThrough: false, opacity: 1, forceMotion: false, music: true, meeting: true, hideBuddy: false, compact: false }
const file = (): string => join(app.getPath('userData'), 'settings.json')

export function loadSettings(): Settings {
  try {
    return { ...DEFAULTS, ...JSON.parse(readFileSync(file(), 'utf8')) }
  } catch {
    return { ...DEFAULTS }
  }
}

export function saveSettings(s: Settings): void {
  try {
    writeFileSync(file(), JSON.stringify(s))
  } catch (err) {
    console.error('[settings] falha ao salvar:', err)
  }
}
