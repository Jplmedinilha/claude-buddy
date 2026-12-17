// Versões novas pelos releases do GitHub (electron-updater). As regras ficam em `shared/update.ts`; aqui, os timers e a
// conversa com o `autoUpdater`, com o I/O injetado para testar sem rede.
import { join } from 'node:path'
import {
  INITIAL_UPDATE,
  isManual,
  nextUpdate,
  releaseUrl,
  type CheckOutcome,
  type UpdateEvent,
  type UpdateMode,
  type UpdateState
} from '../shared/update'

/** A primeira consulta espera a primeira consulta de uso passar; depois, a cada 6 h. */
export const FIRST_CHECK_MS = 30_000
export const CHECK_EVERY_MS = 6 * 3600_000

/** O pedaço do `autoUpdater` (electron-updater) que o app usa. */
export interface UpdaterLike {
  autoDownload: boolean
  autoInstallOnAppQuit: boolean
  logger: unknown
  on(event: string, listener: (...args: any[]) => void): unknown
  checkForUpdates(): Promise<{ isUpdateAvailable?: boolean; updateInfo: { version: string } } | null>
  quitAndInstall(isSilent?: boolean, isForceRunAfter?: boolean): void
}

/** Timers injetáveis (o teste usa um relógio falso). */
export interface Timers {
  setTimeout(cb: () => void, ms: number): unknown
  clearTimeout(id: unknown): void
}

const realTimers: Timers = {
  setTimeout: (cb, ms) => {
    const id = setTimeout(cb, ms)
    id.unref?.()
    return id
  },
  clearTimeout: (id) => clearTimeout(id as ReturnType<typeof setTimeout>)
}

/**
 * Como esta cópia recebe versões novas. O portátil (`PORTABLE_EXECUTABLE_FILE`) e uma pasta sem permissão de escrita só
 * avisam. A escrita é testada de verdade, criando e apagando um arquivo: no Windows, `fs.access` com `W_OK` só olha o
 * atributo "somente leitura" e ignora as permissões da pasta.
 */
export function updateMode(o: {
  portableFile: string | undefined
  appDir: string
  fs: { writeFileSync(path: string, data: string): void; unlinkSync(path: string): void }
}): UpdateMode {
  if (o.portableFile) return 'portable'
  const probe = join(o.appDir, `.buddy-write-test-${process.pid}`)
  try {
    o.fs.writeFileSync(probe, '')
    o.fs.unlinkSync(probe)
    return 'auto'
  } catch {
    return 'protected'
  }
}

export interface UpdaterDeps {
  updater: UpdaterLike
  mode: UpdateMode
  /** A preferência "Procurar novas versões". */
  enabled: boolean
  openExternal(url: string): void
  timers?: Timers
  /** O estado mudou (procurando, baixando, pronta...): a tela de configurações acompanha. */
  onChange?(state: UpdateState): void
}

export interface Updater {
  state(): UpdateState
  /** Liga ou desliga as consultas automáticas. Religar consulta na hora e recomeça a contar as 6 h. */
  setEnabled(on: boolean): void
  /** Consulta pedida pelo usuário: vale mesmo com a preferência desligada, e o erro volta para a caixa de diálogo. */
  checkNow(): Promise<CheckOutcome>
  /** Modo `auto`, versão baixada: fecha, instala sem mostrar o instalador e reabre. */
  install(): void
  /** Modo manual, versão encontrada: abre a página do release no navegador. */
  openRelease(): void
  stop(): void
}

const messageOf = (err: unknown): string => (err instanceof Error ? err.message : String(err))

export function createUpdater({ updater, mode, enabled, openExternal, timers = realTimers, onChange }: UpdaterDeps): Updater {
  let state: UpdateState = INITIAL_UPDATE
  let on = enabled
  let timer: unknown = null
  let stopped = false

  const apply = (event: UpdateEvent): void => {
    const next = nextUpdate(state, event, mode)
    if (next === state) return
    state = next
    onChange?.(state)
  }

  // No modo manual nunca baixa: no portátil o instalador criaria uma segunda cópia, e na pasta protegida pediria
  // administrador.
  updater.autoDownload = !isManual(mode)
  updater.autoInstallOnAppQuit = !isManual(mode)
  // O logger padrão escreveria tudo no console. Só avisos e erros, com prefixo.
  updater.logger = {
    info: () => {},
    debug: () => {},
    warn: (m: unknown) => console.warn('[updater]', m),
    error: (m: unknown) => console.error('[updater]', m)
  }
  updater.on('checking-for-update', () => apply({ type: 'checking' }))
  updater.on('update-available', (info: { version: string }) => apply({ type: 'available', version: info.version }))
  updater.on('update-not-available', () => apply({ type: 'none' }))
  updater.on('download-progress', () => apply({ type: 'progress' }))
  updater.on('update-downloaded', (info: { version: string }) => apply({ type: 'downloaded', version: info.version }))
  updater.on('error', (err: unknown) => apply({ type: 'error', message: messageOf(err) }))

  /** Consulta em segundo plano: falha vira estado `error` e um aviso no log, nunca uma caixa de diálogo. */
  const background = (): void => {
    updater.checkForUpdates().catch((err: unknown) => {
      apply({ type: 'error', message: messageOf(err) })
      console.warn('[updater] falha ao procurar versão nova:', messageOf(err))
    })
  }

  const schedule = (ms: number): void => {
    timers.clearTimeout(timer)
    timer = timers.setTimeout(() => {
      timer = null
      if (stopped || !on) return
      background()
      schedule(CHECK_EVERY_MS)
    }, ms)
  }

  if (on) schedule(FIRST_CHECK_MS)

  return {
    state: () => state,
    setEnabled: (next) => {
      if (next === on || stopped) return
      on = next
      if (!on) {
        timers.clearTimeout(timer)
        timer = null
        return
      }
      background()
      schedule(CHECK_EVERY_MS)
    },
    checkNow: async () => {
      try {
        const r = await updater.checkForUpdates()
        // Versões antigas do electron-updater não têm `isUpdateAvailable`: aí o evento já decidiu o estado.
        const found = r && (r.isUpdateAvailable ?? (state.status !== 'idle' && state.version === r.updateInfo.version))
        return found ? { kind: 'found', version: r.updateInfo.version } : { kind: 'latest' }
      } catch (err) {
        apply({ type: 'error', message: messageOf(err) })
        return { kind: 'error', message: messageOf(err) }
      }
    },
    install: () => {
      if (state.status === 'ready' && !isManual(mode)) updater.quitAndInstall(true, true)
    },
    openRelease: () => {
      if (state.version) openExternal(releaseUrl(state.version))
    },
    stop: () => {
      stopped = true
      timers.clearTimeout(timer)
      timer = null
    }
  }
}
