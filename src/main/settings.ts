import { app } from 'electron'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { DEFAULT_FESTIVE, parseFestive, type FestivePrefs } from '../shared/festive'
import { isLang, type Lang } from '../shared/i18n'
import { DEFAULT_LIFE, parseLife, type BuddyLife } from '../shared/life'
import { DEFAULT_GUARD, GUARD_KINDS, parseGuard, withNewKinds, type GuardKind, type GuardPrefs } from '../shared/guard'
import { DEFAULT_WORKDAY, parseWorkday, type Workday } from '../shared/workday'
import { ALERT_LEVELS, clampBuddies, DEFAULT_ALERT, DEFAULT_MAX_BUDDIES, OPACITIES, THEMES, type Theme } from '../shared/prefs'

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
  /** Faixa presa em cima da barra de tarefas, no lugar do card (veja `shared/taskbar.ts`). */
  taskbar: boolean
  /**
   * Posição da faixa: a borda direita da pílula, em DIP a partir da ponta esquerda da barra de tarefas (a pílula fica
   * parada quando os bonecos somem). Ausente = colada à esquerda da área de notificação.
   */
  taskbarRight?: number
  /**
   * O `id` (do Electron) do monitor em cuja barra de tarefas a faixa fica. Ausente = o principal. Desconectado, a faixa vai
   * para o principal, mas a escolha continua salva e volta a valer quando ele voltar.
   */
  taskbarDisplay?: number
  /** Pasta da conta do Claude Code escolhida na bandeja. Ausente = `~/.claude`, ou a primeira encontrada. */
  account?: string
  /** Pastas de conta fora do home, adicionadas pela bandeja ("Adicionar pasta…"). */
  extraAccounts: string[]
  /** Procura versões novas no GitHub sozinho ("Procurar novas versões"). Desligada, só o "Procurar agora" consulta. */
  checkUpdates: boolean
  /** Idioma escolhido nas configurações. Ausente = o do Windows (`langFor`). */
  lang?: Lang
  /** Tema do card, da pílula e da janela de configurações. */
  theme: Theme
  /** Acima de quanto (%) as barras ficam vermelhas. */
  alertAt: number
  /** Notificação do Windows quando a sessão ou a semana passam de `alertAt`. */
  notify: boolean
  /** Quantos bonecos aparecem, um por sessão (1 a `BUDDY_LIMIT`). */
  maxBuddies: number
  /** O expediente (barra, fogos, hora extra). Conferido por inteiro: os campos dependem uns dos outros. */
  workday: Workday
  /** Videogame, cerveja, chapéu, suor, festa no reset, cochilo, alongamento e clique. */
  life: BuddyLife
  /** Roupas festivas: só o que a pessoa mudou (festas desligadas e datas). */
  festive: FestivePrefs
  /** O filtro de dados pessoais (`hooks/buddy-guard.js`): ligado em todas as contas e o que ele procura. */
  guard: GuardPrefs
  /**
   * Os tipos de dado que a tela já mostrava quando a preferência do filtro foi salva. Um tipo que surgir depois vem ligado
   * (`withNewKinds`); o que a pessoa desmarcou continua desmarcado.
   */
  guardSeen: GuardKind[]
  /** A última versão cujas novidades foram mostradas. Ausente num arquivo antigo = veio de uma versão anterior. */
  lastSeenVersion?: string
}

/**
 * Valores de quem nunca mexeu na bandeja. Cada mudança grava o objeto inteiro, então um valor salvo vale mais que o padrão
 * (mudar um padrão aqui não muda a escolha de quem já tem o arquivo).
 */
const DEFAULTS: Settings = {
  locked: false,
  clickThrough: true,
  opacity: 1,
  forceMotion: false,
  music: true,
  meeting: true,
  hideBuddy: false,
  compact: false,
  taskbar: true,
  extraAccounts: [],
  checkUpdates: true,
  theme: 'system',
  alertAt: DEFAULT_ALERT,
  notify: false,
  maxBuddies: DEFAULT_MAX_BUDDIES,
  workday: DEFAULT_WORKDAY,
  life: DEFAULT_LIFE,
  festive: DEFAULT_FESTIVE,
  guard: DEFAULT_GUARD,
  guardSeen: [...GUARD_KINDS]
}
const file = (): string => join(app.getPath('userData'), 'settings.json')

let existed = false
/** Havia um arquivo de configurações ao abrir: quem não tem `lastSeenVersion` veio de uma versão antiga (não é a 1ª instalação). */
export const hadSettingsFile = (): boolean => existed

export function loadSettings(): Settings {
  try {
    const raw = JSON.parse(readFileSync(file(), 'utf8')) as Record<string, unknown>
    const s: Settings = { ...DEFAULTS, ...raw }
    existed = true
    // Arquivo editado à mão ou de outra versão: caminho que não é texto viraria exceção ao procurar as contas.
    s.extraAccounts = Array.isArray(s.extraAccounts) ? s.extraAccounts.filter((d) => typeof d === 'string' && d.length > 0) : []
    if (typeof s.account !== 'string') delete s.account
    if (typeof s.taskbarRight !== 'number' || !Number.isFinite(s.taskbarRight)) delete s.taskbarRight
    if (!Number.isSafeInteger(s.taskbarDisplay)) delete s.taskbarDisplay
    if (typeof s.checkUpdates !== 'boolean') s.checkUpdates = DEFAULTS.checkUpdates
    if (!isLang(s.lang)) delete s.lang
    if (!THEMES.includes(s.theme)) s.theme = DEFAULTS.theme
    if (!(ALERT_LEVELS as readonly number[]).includes(s.alertAt)) s.alertAt = DEFAULTS.alertAt
    if (typeof s.notify !== 'boolean') s.notify = DEFAULTS.notify
    if (!(OPACITIES as readonly number[]).includes(s.opacity)) s.opacity = DEFAULTS.opacity
    s.maxBuddies = clampBuddies(s.maxBuddies)
    // Inválido ou ausente vira o padrão; com o almoço ou o videogame desligados, os horários continuam guardados.
    s.workday = parseWorkday(s.workday) ?? DEFAULT_WORKDAY
    s.life = parseLife(s.life) ?? DEFAULT_LIFE
    // Quem veio da 0.9.0 não tem `festive`: a roupa vem ligada e nenhuma outra preferência muda.
    s.festive = parseFestive(s.festive) ?? DEFAULT_FESTIVE
    // Os tipos que surgiram depois de a preferência ser salva vêm ligados; dali em diante, todos já foram vistos.
    const guard = parseGuard(raw.guard)
    s.guard = guard ? withNewKinds(guard, raw.guardSeen) : DEFAULT_GUARD
    s.guardSeen = [...GUARD_KINDS]
    if (typeof s.lastSeenVersion !== 'string') delete s.lastSeenVersion
    return s
  } catch {
    return { ...DEFAULTS, extraAccounts: [] }
  }
}

export function saveSettings(s: Settings): void {
  try {
    writeFileSync(file(), JSON.stringify(s))
  } catch (err) {
    console.error('[settings] falha ao salvar:', err)
  }
}
