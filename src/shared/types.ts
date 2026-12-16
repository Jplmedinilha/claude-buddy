export const BUDDY_STATES = [
  'idle',
  'thinking',
  'hammering',
  'reading',
  'typing',
  'searching',
  'delegating',
  'carrying',
  'waving',
  'dizzy'
] as const
export type BuddyState = (typeof BUDDY_STATES)[number]

/** Eventos do Claude Code que o hook repassa (veja `hooks/buddy-hook.js`). */
export const HOOK_EVENTS = [
  'UserPromptSubmit',
  'PreToolUse',
  'PostToolUse',
  'Notification',
  'Stop',
  'StopFailure',
  'SessionEnd'
] as const

/** O que o main guarda de cada evento: só o necessário para escolher a animação. */
export interface HookEvent {
  hook_event_name: (typeof HOOK_EVENTS)[number]
  session_id: string
  tool_name?: string
}

export interface UsageWindow {
  /** Porcentagem de 0 a 100. */
  utilization: number | null
  /** ISO 8601. */
  resetsAt: string | null
}

export interface UsageSnapshot {
  status: 'ok' | 'loading' | 'no-token' | 'auth' | 'error'
  fiveHour: UsageWindow | null
  sevenDay: UsageWindow | null
  /** Epoch ms do último sucesso. */
  updatedAt: number | null
}

/** Status do Spotify na central de mídia do Windows (`none` = fechado ou sem sessão). */
export type MediaStatus = 'playing' | 'paused' | 'none'

/** O que o bonequinho faz com a música: dança enquanto toca; o fone fica um pouco mais. */
export interface MusicState {
  playing: boolean
  headphones: boolean
}

/** Preferências da bandeja que o renderer precisa conhecer. */
export interface WidgetPrefs {
  locked: boolean
  forceMotion: boolean
  /** Só o card: sem bonequinho, cadeira e cooler. */
  hideBuddy: boolean
  /** Card pequeno, só com as barras. */
  compact: boolean
}

/** API exposta pelo preload em `window.buddy`. */
export interface BuddyApi {
  /** Avisa o main que o renderer já assinou os canais; o main reenvia o estado atual. */
  ready(): void
  onPrefs(cb: (prefs: WidgetPrefs) => void): () => void
  onUsage(cb: (usage: UsageSnapshot) => void): () => void
  onState(cb: (state: BuddyState) => void): () => void
  onMusic(cb: (music: MusicState) => void): () => void
  /** O mouse está sobre algo clicável (card, painel): a janela para de deixar cliques passarem. */
  setInteractive(interactive: boolean): void
  /** Começa/termina o arrasto da janela pela alça do card. */
  drag(active: boolean): void
}
