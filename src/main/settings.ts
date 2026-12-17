import { app } from 'electron'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { isLang, type Lang } from '../shared/i18n'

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
  /** Pasta da conta do Claude Code escolhida na bandeja. Ausente = `~/.claude`, ou a primeira encontrada. */
  account?: string
  /** Pastas de conta fora do home, adicionadas pela bandeja ("Adicionar pasta…"). */
  extraAccounts: string[]
  /** Procura versões novas no GitHub sozinho ("Procurar novas versões"). Desligada, só o "Procurar agora" consulta. */
  checkUpdates: boolean
  /** Idioma escolhido na bandeja. Ausente = o do Windows (`langFor`). */
  lang?: Lang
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
  checkUpdates: true
}
const file = (): string => join(app.getPath('userData'), 'settings.json')

export function loadSettings(): Settings {
  try {
    const s: Settings = { ...DEFAULTS, ...JSON.parse(readFileSync(file(), 'utf8')) }
    // Arquivo editado à mão ou de outra versão: caminho que não é texto viraria exceção ao procurar as contas.
    s.extraAccounts = Array.isArray(s.extraAccounts) ? s.extraAccounts.filter((d) => typeof d === 'string' && d.length > 0) : []
    if (typeof s.account !== 'string') delete s.account
    if (typeof s.taskbarRight !== 'number' || !Number.isFinite(s.taskbarRight)) delete s.taskbarRight
    if (typeof s.checkUpdates !== 'boolean') s.checkUpdates = DEFAULTS.checkUpdates
    if (!isLang(s.lang)) delete s.lang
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
