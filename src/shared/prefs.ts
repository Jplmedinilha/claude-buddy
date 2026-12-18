// As preferências que a tela de configurações mostra e muda. Lógica pura: o que vale, o que o renderer pode pedir e o
// que ele recebe. Quem aplica (janela, bandeja, hooks) é o main.
import { isLang, type Lang } from './i18n'
import type { UpdateState } from './update'
import { parseFestive, type FestivePrefs } from './festive'
import { parseLife, type BuddyLife } from './life'
import { parseWorkday, type Workday } from './workday'
import type { DisplayChoice } from './taskbar'
import { parseGuard, type GuardAccount, type GuardBlocks, type GuardPrefs } from './guard'

export const THEMES = ['system', 'dark', 'light'] as const
/** `system` segue o tema do Windows. */
export type Theme = (typeof THEMES)[number]
/** O tema que o renderer desenha, já resolvido. */
export type ResolvedTheme = 'dark' | 'light'

/** Os três jeitos do widget: card completo, só as barras ou a faixa em cima da barra de tarefas. */
export const MODES = ['normal', 'compact', 'taskbar'] as const
export type WidgetMode = (typeof MODES)[number]

export const OPACITIES = [1, 0.8, 0.6] as const
/** Acima de quanto (%) as barras ficam vermelhas, e quando a notificação avisa. */
export const ALERT_LEVELS = [70, 80, 90] as const
export const DEFAULT_ALERT = 80

/** O máximo que a tela de configurações deixa escolher. */
export const BUDDY_LIMIT = 6
/** Quantos bonecos aparecem para quem nunca mexeu. */
export const DEFAULT_MAX_BUDDIES = 3
/** Acima disso, a tela avisa que a janela fica mais larga e o desenho gasta mais. */
export const LIGHT_BUDDIES = 3

export const BOOL_KEYS = [
  'locked',
  'clickThrough',
  'hideBuddy',
  'forceMotion',
  'music',
  'meeting',
  'checkUpdates',
  'notify',
  'startWithWindows',
  'integration'
] as const
export type BoolKey = (typeof BOOL_KEYS)[number]

/** Uma mudança pedida pela tela de configurações, já conferida. */
export type SettingChange =
  | { key: 'lang'; value: Lang }
  | { key: 'theme'; value: Theme }
  | { key: 'mode'; value: WidgetMode }
  | { key: 'opacity'; value: number }
  | { key: 'alertAt'; value: number }
  | { key: 'maxBuddies'; value: number }
  | { key: 'account'; value: string }
  /** O `id` do monitor (do Electron) em cuja barra de tarefas a faixa fica. */
  | { key: 'taskbarDisplay'; value: number }
  | { key: 'workday'; value: Workday }
  | { key: 'festive'; value: FestivePrefs }
  | { key: 'life'; value: BuddyLife }
  /** O filtro de dados pessoais: ligado e os tipos de dado que ele procura. */
  | { key: 'guard'; value: GuardPrefs }
  | { key: BoolKey; value: boolean }

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null
const oneOf = <T>(list: readonly T[], v: unknown): v is T => list.includes(v as T)

/** O máximo de bonecos dentro do que cabe (1 a `BUDDY_LIMIT`). Valor estranho no arquivo vira o padrão. */
export function clampBuddies(v: unknown): number {
  if (typeof v !== 'number' || !Number.isFinite(v)) return DEFAULT_MAX_BUDDIES
  return Math.min(BUDDY_LIMIT, Math.max(1, Math.round(v)))
}

/**
 * Confere o que o renderer mandou: chave conhecida e valor do tipo certo. Qualquer outra coisa vira `null` e é ignorada
 * (o renderer não é confiável como o main).
 */
export function parseSetting(raw: unknown): SettingChange | null {
  if (!isObject(raw) || typeof raw.key !== 'string') return null
  const { key, value } = raw
  switch (key) {
    case 'lang':
      return isLang(value) ? { key, value } : null
    case 'theme':
      return oneOf(THEMES, value) ? { key, value } : null
    case 'mode':
      return oneOf(MODES, value) ? { key, value } : null
    case 'opacity':
      return oneOf(OPACITIES, value) ? { key, value } : null
    case 'alertAt':
      return oneOf(ALERT_LEVELS, value) ? { key, value } : null
    case 'maxBuddies':
      return typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= BUDDY_LIMIT ? { key, value } : null
    case 'account':
      return typeof value === 'string' && value.length > 0 ? { key, value } : null
    case 'taskbarDisplay':
      // Se o monitor existe, quem confere é o main (a lista muda quando um monitor é ligado ou desligado).
      return Number.isSafeInteger(value) ? { key, value: value as number } : null
    case 'workday': {
      // Conferido por inteiro: os campos dependem uns dos outros (saída depois da entrada, almoço dentro do expediente).
      const w = parseWorkday(value)
      return w ? { key, value: w } : null
    }
    case 'festive': {
      const f = parseFestive(value)
      return f ? { key, value: f } : null
    }
    case 'life': {
      const l = parseLife(value)
      return l ? { key, value: l } : null
    }
    case 'guard': {
      const g = parseGuard(value)
      return g ? { key, value: g } : null
    }
  }
  return oneOf(BOOL_KEYS, key) && typeof value === 'boolean' ? { key, value } : null
}

/** O modo a partir das duas flags salvas. A barra de tarefas vence: o modo compacto fica guardado para quando ela sair. */
export const modeOf = (s: { compact: boolean; taskbar: boolean }): WidgetMode =>
  s.taskbar ? 'taskbar' : s.compact ? 'compact' : 'normal'

/** As flags de um modo. Ir para a barra de tarefas não mexe no compacto (ele volta ao sair dela). */
export function modeFlags(mode: WidgetMode, compact: boolean): { compact: boolean; taskbar: boolean } {
  if (mode === 'taskbar') return { compact, taskbar: true }
  return { compact: mode === 'compact', taskbar: false }
}

/** Tudo que a tela de configurações mostra. O main manda de novo a cada mudança, venha ela de onde vier. */
export interface SettingsView {
  lang: Lang
  theme: Theme
  resolvedTheme: ResolvedTheme
  startWithWindows: boolean
  mode: WidgetMode
  locked: boolean
  clickThrough: boolean
  opacity: number
  alertAt: number
  notify: boolean
  hideBuddy: boolean
  maxBuddies: number
  forceMotion: boolean
  music: boolean
  meeting: boolean
  accounts: { dir: string; label: string }[]
  /** A pasta da conta acompanhada agora. */
  account: string | null
  integration: 'all' | 'some' | 'none'
  guard: GuardPrefs
  /** Cada conta e se o filtro está nela de fato (uma conta com o `settings.json` inválido fica de fora). */
  guardAccounts: GuardAccount[]
  /** Os prompts barrados na última semana (do registro do hook: só a hora e os tipos). */
  guardBlocks: GuardBlocks
  workday: Workday
  life: BuddyLife
  festive: FestivePrefs
  /** O widget está na faixa da barra de tarefas: lá não há fogos ("Ver o show" mostra só a comemoração). */
  taskbar: boolean
  /** Os monitores ligados, da esquerda para a direita. A escolha só aparece na tela com mais de um. */
  displays: DisplayChoice[]
  /** O `id` do monitor onde a faixa está agora (o escolhido, ou o principal se ele foi desconectado). */
  taskbarDisplay: number
  version: string
  /** Acabou de atualizar e a tela ainda não foi aberta: as novidades ficam destacadas. */
  newsHighlight: boolean
  updates: {
    /** Só o app empacotado procura versão nova. */
    packaged: boolean
    /** Portátil ou numa pasta protegida: só avisa e abre a página. */
    manual: boolean
    enabled: boolean
    state: UpdateState
  }
}

/** Ações da tela de configurações que não são uma preferência. */
/** `retryGuard`: instala de novo o filtro nas contas em que ele falta. */
export const SETTINGS_ACTIONS = ['addAccount', 'installUpdate', 'openRelease', 'openReleases', 'previewShow', 'retryGuard'] as const
export type SettingsAction = (typeof SETTINGS_ACTIONS)[number]
export const isSettingsAction = (v: unknown): v is SettingsAction => oneOf(SETTINGS_ACTIONS, v)
