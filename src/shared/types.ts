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
  'SessionStart',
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

/** Quantos bonequinhos cabem na tela. Com mais sessões, aparecem as que mandaram eventos por último. */
export const MAX_BUDDIES = 3

/** Um bonequinho por sessão do Claude Code. O `slot` (0 a 2) fixa a cor dele enquanto a sessão existir. */
export interface CrewMember {
  slot: number
  state: BuddyState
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

/** O que o watcher do Windows lê do Teams: microfone e câmera abertos (nada da reunião em si). */
export interface MeetingReading {
  mic: boolean
  cam: boolean
}

/** Em reunião no Teams (luz "no ar", headset, webcam) e com a câmera ligada (obturador aberto, LED aceso). */
export interface MeetingState {
  inMeeting: boolean
  camera: boolean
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
  /** Os bonequinhos na tela, em ordem de `slot`. Sem sessões, vem um só, parado. */
  onCrew(cb: (crew: CrewMember[]) => void): () => void
  onMusic(cb: (music: MusicState) => void): () => void
  /** Reunião no Teams. Tem prioridade sobre a música: os dois nunca aparecem juntos. */
  onMeeting(cb: (meeting: MeetingState) => void): () => void
  /** O mouse está sobre algo clicável (card, painel): a janela para de deixar cliques passarem. */
  setInteractive(interactive: boolean): void
  /** Começa/termina o arrasto da janela pela alça do card. */
  drag(active: boolean): void
}
