import type { Lang } from './i18n'
import type { FestivePrefs } from './festive'
import type { BuddyLife } from './life'
import type { ResolvedTheme, SettingChange, SettingsAction, SettingsView } from './prefs'
import type { ShowLevel, Workday } from './workday'
import type { FastClock } from './clock'
import type { Away, FlightLook, Grab, Point } from './flight'
import type { GuardTestResult } from './guard'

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
  'dizzy',
  'shredding'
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

/**
 * O filtro de dados pessoais (`hooks/buddy-guard.js`) barrou um prompt. Não é um evento do Claude Code: fica fora de
 * `HOOK_EVENTS` (e de `EVENTS` em `scripts/hooks.mjs`), mas chega pelo mesmo `/event`.
 */
export const GUARD_EVENT = 'PromptBlocked'

/** O que o main guarda de cada evento: só o necessário para escolher a animação. */
export interface HookEvent {
  hook_event_name: (typeof HOOK_EVENTS)[number] | typeof GUARD_EVENT
  session_id: string
  tool_name?: string
  /** Tipo do `Notification` (`permission_prompt`, `idle_prompt`…). Nunca o texto do aviso. Ausente em hook antigo. */
  notification_type?: string
  /** Pasta da conta do Claude Code que mandou o evento. Ausente (hook antigo) = `~/.claude`. */
  config_dir?: string
}

/**
 * Um bonequinho por sessão do Claude Code, até o máximo escolhido nas configurações (`maxBuddies`). O `slot` (0 até o
 * máximo − 1) fixa a cor dele enquanto a sessão existir.
 */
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
  /** `limited`: o servidor pediu uma pausa nas consultas (429). */
  status: 'ok' | 'loading' | 'no-token' | 'auth' | 'limited' | 'error'
  fiveHour: UsageWindow | null
  sevenDay: UsageWindow | null
  /** Epoch ms do último sucesso. */
  updatedAt: number | null
  /**
   * Conta do Claude Code destes números (nome da pasta). Vai junto com eles para o card nunca mostrar os números de uma
   * conta com o nome de outra. Ausente com uma conta só: o nome não ajudaria em nada.
   */
  account?: string
  /**
   * Só com `status: 'error'`: o motivo técnico da falha (`ERR_TUNNEL_CONNECTION_FAILED / ERR_CONNECTION_TIMED_OUT`, nessa
   * ordem: pelo proxy e direto; ou `HTTP 503`). Vai no card para o suporte saber o que a rede respondeu.
   */
  failure?: string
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
  /**
   * Modo barra de tarefas: a faixa fica em cima da barra, que tem essa altura (DIP). `roof` = a barra está embaixo e sobra
   * espaço em cima dela para os bonecos subirem na pílula (veja `stripLayout`). `scale` = a escala do monitor da faixa,
   * a mesma que o main usou para o tamanho da janela (o `devicePixelRatio` chega atrasado ao trocar de monitor).
   * `null` = card normal.
   */
  taskbar: { height: number; roof: boolean; scale: number } | null
  /** Idioma dos textos (escolhido na bandeja, ou o do Windows). */
  lang: Lang
  /** O tema já resolvido (`system` vira o do Windows). */
  theme: ResolvedTheme
  /** Acima de quanto (%) as barras ficam vermelhas. */
  alertAt: number
  /** Quantos bonecos podem aparecer: o palco abre lugares para eles. */
  maxBuddies: number
  /** Os cliques atravessam a janela: sem área clicável nos bonecos (a reação ao clique não funciona). */
  clickThrough: boolean
  workday: Workday
  life: BuddyLife
  festive: FestivePrefs
  /** Só no `dev:mock`: o relógio acelerado do expediente. */
  clock?: FastClock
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
  /** `true` = falta ligar a integração com o Claude Code: o card mostra o aviso que abre a ativação. */
  onIntegration(cb: (missing: boolean) => void): () => void
  /** "Ver o show" na tela de configurações: o widget faz o show como num marco de verdade. */
  onShow(cb: (level: ShowLevel) => void): () => void
  /** Clicou no aviso: o main pergunta se pode ligar a integração e liga. */
  setupIntegration(): void
  /** O mouse está sobre algo clicável (card, painel): a janela para de deixar cliques passarem. */
  setInteractive(interactive: boolean): void
  /** Como `setInteractive`, mas vale também no modo click-through: só para o aviso da integração. */
  setAlwaysInteractive(interactive: boolean): void
  /** Começa/termina o arrasto da janela pela alça do card. */
  drag(active: boolean): void
  /** Painel de debug: abre a tela de configurações com as novidades destacadas, como depois de atualizar. */
  showNews(): void

  // O boneco jogado pela tela.
  /** Agarrou um boneco: a janelinha do voo o leva no cursor. Com ele já no ar, o main ignora. */
  grab(g: Grab): void
  /** Soltou: ele voa, cai e volta a pé. */
  throwBuddy(slot: number): void
  /** Os pés do boneco agarrado, na janela do widget (o alvo da volta). `null` = ele saiu do widget: o voo acaba. */
  buddyHome(slot: number, p: Point | null): void
  /** Um boneco saiu do lugar ou voltou. A volta vem em todo fim de voo, mesmo sem a saída antes. */
  onAway(cb: (away: Away) => void): () => void

  // Janelinha do voo (o main só aceita `flightReady` vindo dela).
  onFlight(cb: (look: FlightLook) => void): () => void
  /** Assinou o canal, ou o desenho novo já está na tela. */
  flightReady(): void

  // Tela de configurações (o main só aceita estes pedidos vindos dela).
  /** O estado de tudo que a tela mostra; chega de novo a cada mudança. */
  onSettings(cb: (view: SettingsView) => void): () => void
  /** A tela assinou o canal: o main manda o estado atual. */
  settingsReady(): void
  /** Muda uma preferência (o main confere a chave e o valor). */
  set(change: SettingChange): void
  /** Adicionar pasta de conta, instalar ou baixar a versão nova. */
  settingsAction(action: SettingsAction): void
  /** "Procurar agora": o texto do resultado, para mostrar na própria tela. */
  checkUpdates(): Promise<{ message: string; detail?: string; error: boolean } | null>
  /**
   * "Testar um texto" do filtro: os tipos de dado que o hook acharia (todos os tipos, ligados ou não) e, com os ligados,
   * a versão mascarada e o código "eu revisei" do bloqueio. O texto não é guardado nem logado. `null` = recusado (texto
   * grande demais ou pedido de fora da tela).
   */
  guardTest(text: string): Promise<GuardTestResult | null>
}
