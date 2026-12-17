import { app, ipcMain, powerMonitor, shell, type BrowserWindow, type Tray } from 'electron'
import { autoUpdater } from 'electron-updater'
import { unlinkSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import type { CrewMember, MediaStatus, MeetingReading, MeetingState, MusicState, UsageSnapshot } from '../shared/types'
import { loadSettings, saveSettings } from './settings'
import { createWindow } from './window'
import { createTray, hookFile, offerIntegration } from './tray'
import { installEverywhere, integrationState, refreshHookCopy } from './integration'
import { createMouseControl } from './mouse'
import { createPlacement } from './placement'
import { mockUpdater, startMock } from './mock'
import { createUpdater, updateMode } from './updater'
import { checkMessage, INITIAL_UPDATE, updateItems, type UpdateMode } from '../shared/update'
import { langFor, strings, type Lang } from '../shared/i18n'
import { startEventServer } from './events'
import { createUsagePoller, credentialsPath, readToken } from './usage'
import { findAccounts } from './accounts'
import { chooseAccount, isFromAccount, sameDir, type Account } from '../shared/accounts'
import { sameCrew, SessionTracker } from '../shared/sessions'
import { HEADPHONES_GRACE_MS, MusicTracker } from '../shared/music'
import { MEETING_GRACE_MS, MeetingTracker } from '../shared/meeting'
import { startMediaWatcher, type WatchFlags } from './media'

let win: BrowserWindow | null = null
let tray: Tray | null = null // referência global para o GC não sumir com o ícone

let usage: UsageSnapshot = { status: 'loading', fiveHour: null, sevenDay: null, updatedAt: null }
let crew: CrewMember[] = [{ slot: 0, state: 'idle' }]
const sessions = new SessionTracker()
/** Confere de tempos em tempos as sessões paradas (3 min sem eventos → idle; 30 min → o boneco vai embora). */
const STALE_CHECK_MS = 15_000
const music = new MusicTracker()
let musicSent: MusicState = music.state(0)
let graceTimer: ReturnType<typeof setTimeout> | undefined
const meeting = new MeetingTracker()
let meetingSent: MeetingState = meeting.state(0)
let meetingTimer: ReturnType<typeof setTimeout> | undefined

/** A conta que o Claude Code usa sem `CLAUDE_CONFIG_DIR`; hook antigo, sem a pasta no comando, é dela. */
const DEFAULT_DIR = join(homedir(), '.claude')
/** De quanto em quanto tempo procura contas novas ou que sumiram (o menu também procura ao abrir). */
const ACCOUNTS_CHECK_MS = 30_000
let accounts: Account[] = []
let active: Account | null = null
/** Falta a integração em alguma conta: o card mostra o aviso. Sem conta nenhuma, o card já avisa da falta de login. */
let integrationMissing = false

const sameAccount = (a: Account | null, b: Account | null): boolean => a === b || (!!a && !!b && sameDir(a.dir, b.dir))
/** Com uma conta só, o card não mostra nome nenhum. */
const labelOf = (acc: Account | null): string | undefined => (acc && accounts.length > 1 ? acc.label : undefined)

function send(channel: string, value: unknown): void {
  if (win && !win.isDestroyed()) win.webContents.send(channel, value)
}

function setCrew(next: CrewMember[]): void {
  if (sameCrew(next, crew)) return
  crew = next
  send('buddy:crew', crew)
}

/** Relê o settings.json das contas e avisa o renderer quando o aviso da integração deve aparecer ou sumir. */
function syncIntegration(): void {
  const missing = accounts.length > 0 && integrationState(accounts) !== 'all'
  if (missing === integrationMissing) return
  integrationMissing = missing
  send('buddy:integration', missing)
}

function sendMusic(): void {
  const next = music.state(Date.now())
  if (next.playing === musicSent.playing && next.headphones === musicSent.headphones) return
  musicSent = next
  send('buddy:music', next)
}

function onMedia(status: MediaStatus): void {
  music.set(status, Date.now())
  sendMusic()
  clearTimeout(graceTimer)
  // Reavalia quando o prazo do fone acabar (ele tira o fone sozinho).
  if (status !== 'playing') graceTimer = setTimeout(sendMusic, HEADPHONES_GRACE_MS + 50)
}

function sendMeeting(): void {
  const next = meeting.state(Date.now())
  if (next.inMeeting === meetingSent.inMeeting && next.camera === meetingSent.camera) return
  meetingSent = next
  send('buddy:meeting', next)
}

function onMeeting(r: MeetingReading): void {
  meeting.set(r, Date.now())
  sendMeeting()
  clearTimeout(meetingTimer)
  // Reavalia quando a tolerância acabar (ele sai da reunião sozinho).
  if (!r.mic && !r.cam) meetingTimer = setTimeout(sendMeeting, MEETING_GRACE_MS + 50)
}

if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  app.on('second-instance', () => win?.showInactive())

  app.whenReady().then(() => {
    const settings = loadSettings()
    refreshHookCopy(hookFile())
    win = createWindow(settings)
    /** O idioma escolhido na bandeja, ou o do Windows enquanto ninguém escolheu. */
    const lang = (): Lang => settings.lang ?? langFor(app.getPreferredSystemLanguages()[0] ?? app.getLocale())
    const sendPrefs = (): void => {
      const { locked, forceMotion, hideBuddy, compact } = settings
      send('buddy:prefs', { locked, forceMotion, hideBuddy, compact, taskbar: place.taskbar(), lang: lang() })
    }
    // A tela mudou com o modo barra de tarefas ligado: a faixa já foi reposicionada; a altura pode ter mudado.
    const place = createPlacement(win, settings, sendPrefs, () => tray?.getBounds() ?? null)
    place.apply()
    const mouse = createMouseControl(win, settings, place)
    /** Trocou de modo ou de largura (esconder o boneco muda a faixa): janela e renderer juntos. */
    const applyPlacement = (): void => {
      place.apply()
      sendPrefs()
    }
    const onUsage = (u: UsageSnapshot): void => send('buddy:usage', (usage = u))
    const mock = process.env.BUDDY_MOCK === '1'

    let poller: ReturnType<typeof createUsagePoller> | null = null
    // Um poller por conta: o nome vai grudado nos números dela, então o card nunca mistura uma conta com o nome de outra.
    const startPoller = (): void => {
      poller?.stop()
      poller = null
      const acc = active
      if (mock) {
        onUsage({ ...usage, account: labelOf(acc) })
        return
      }
      onUsage({ status: 'loading', fiveHour: null, sevenDay: null, updatedAt: null, account: labelOf(acc) })
      poller = createUsagePoller({
        readToken: () => (acc ? readToken(credentialsPath(acc.dir)) : null),
        onSnapshot: (u) => onUsage({ ...u, account: labelOf(acc) })
      })
    }
    /** Passa a seguir outra conta: zera as sessões (os bonecos eram da outra) e consulta o uso na hora. */
    const switchTo = (acc: Account | null): void => {
      if (sameAccount(acc, active)) return
      active = acc
      sessions.reset()
      setCrew(sessions.crew(Date.now()))
      startPoller()
    }
    const syncAccounts = (): void => {
      const before = accounts
      accounts = findAccounts(homedir(), settings.extraAccounts)
      const kept = accounts.filter((a) => before.some((b) => sameDir(a.dir, b.dir)))
      const added = accounts.filter((a) => !kept.includes(a))
      // Conta que apareceu com o app aberto ganha o hook se todas as outras já têm (a integração está "ligada").
      if (kept.length > 0 && added.length > 0 && integrationState(kept) === 'all') {
        for (const f of installEverywhere(added, hookFile()).failed) console.warn('[contas] falha ao instalar o hook em', f.label)
      }
      // A pasta salva sumiu: segue a primeira disponível, sem apagar a preferência (ela volta quando a pasta voltar).
      const chosen = chooseAccount(accounts, settings.account, DEFAULT_DIR)
      if (!sameAccount(chosen, active)) switchTo(chosen)
      // Passou de uma conta para várias (ou o contrário): o nome aparece ou some no card.
      else if (labelOf(active) !== usage.account) onUsage({ ...usage, account: labelOf(active) })
      // Mudada por fora (npm run hooks:*, conta nova): o aviso acompanha a cada procura.
      syncIntegration()
    }
    accounts = findAccounts(homedir(), settings.extraAccounts)
    active = chooseAccount(accounts, settings.account, DEFAULT_DIR)
    syncIntegration()
    startPoller()
    setInterval(syncAccounts, ACCOUNTS_CHECK_MS).unref()

    // Depois de suspender, o timer pode estar atrasado: consulta logo ao voltar.
    powerMonitor.on('resume', () => poller?.refresh())
    app.on('before-quit', () => poller?.stop())
    let watcher: { stop(): void } | null = null
    let watching: WatchFlags = { music: false, meeting: false, fullscreen: false }
    // Escondido, ninguém vê o fone: não lê o Spotify. A reunião continua: a luz "no ar" fica no card.
    // Tela cheia só importa para a faixa da barra de tarefas (ela some junto com a barra).
    const wanted = (): WatchFlags => ({
      music: settings.music && !settings.hideBuddy,
      meeting: settings.meeting,
      fullscreen: settings.taskbar
    })
    const applyWatcher = (): void => {
      const want = wanted()
      if (!want.music) {
        clearTimeout(graceTimer)
        music.reset()
        sendMusic()
      }
      if (!want.meeting) {
        clearTimeout(meetingTimer)
        meeting.reset()
        sendMeeting()
      }
      if (!want.fullscreen) place.setFullscreen(false)
      // Um processo só para as três leituras: mudou o que ler, reinicia com as flags novas.
      const same = want.music === watching.music && want.meeting === watching.meeting && want.fullscreen === watching.fullscreen
      if (mock || same) return
      watching = want
      watcher?.stop()
      watcher =
        want.music || want.meeting || want.fullscreen
          ? startMediaWatcher(want, { media: onMedia, meeting: onMeeting, fullscreen: place.setFullscreen })
          : null
    }
    applyWatcher()
    app.on('before-quit', () => watcher?.stop())

    // Versões novas: só no app empacotado (em npm run dev não há o que atualizar), ou falso no modo mock.
    const mode: UpdateMode = !app.isPackaged
      ? 'auto'
      : updateMode({ portableFile: process.env.PORTABLE_EXECUTABLE_FILE, appDir: dirname(process.execPath), fs: { writeFileSync, unlinkSync } })
    const updates =
      app.isPackaged || mock
        ? createUpdater({
            updater: mock ? mockUpdater() : autoUpdater,
            mode,
            enabled: settings.checkUpdates,
            openExternal: (url) => void shell.openExternal(url)
          })
        : null
    app.on('before-quit', () => updates?.stop())
    tray = createTray(win, settings, {
      refresh: () => poller?.refresh(),
      applyMouse: mouse.apply,
      sendPrefs,
      applyWatcher,
      applyPlacement,
      accounts: () => {
        syncAccounts()
        return { list: accounts, active }
      },
      switchAccount: (acc) => {
        settings.account = acc.dir
        saveSettings(settings)
        switchTo(acc)
      },
      addAccount: (dir) => {
        // Uma pasta do home escolhida pelo diálogo já está na lista: não precisa ser guardada.
        const known = [...accounts.map((a) => a.dir), ...settings.extraAccounts].some((d) => sameDir(d, dir))
        if (!known) settings.extraAccounts.push(dir)
        settings.account = dir
        saveSettings(settings)
        syncAccounts()
      },
      integrationChanged: () => syncIntegration(),
      raise: place.raise,
      lang,
      setLang: (l) => {
        settings.lang = l
        saveSettings(settings)
        sendPrefs()
      },
      updates: {
        items: (l) =>
          updateItems({
            lang: l,
            current: app.getVersion(),
            packaged: !!updates,
            mode,
            enabled: settings.checkUpdates,
            state: updates?.state() ?? INITIAL_UPDATE
          }),
        setEnabled: (on) => {
          settings.checkUpdates = on
          saveSettings(settings)
          updates?.setEnabled(on)
        },
        checkNow: async () => {
          if (!updates) return { message: strings(lang()).devNoUpdates, error: false }
          const outcome = await updates.checkNow()
          return { ...checkMessage(outcome, app.getVersion(), mode, updates.state(), lang()), error: outcome.kind === 'error' }
        },
        install: () => updates?.install(),
        openRelease: () => updates?.openRelease(),
        protectedCopy: mode === 'protected'
      }
    })
    // Sem posição salva, a faixa começa colada à bandeja: o ícone só tem lugar depois de criado (e o Windows demora um
    // pouco para posicioná-lo).
    if (settings.taskbar && settings.taskbarRight === undefined) {
      place.apply()
      setTimeout(() => settings.taskbarRight === undefined && place.apply(), 1000)
    }

    ipcMain.on('buddy:ready', (e) => {
      if (e.sender !== win?.webContents) return
      sendPrefs()
      send('buddy:usage', usage)
      send('buddy:crew', crew)
      send('buddy:music', musicSent)
      send('buddy:meeting', meetingSent)
      send('buddy:integration', integrationMissing)
    })

    // O aviso do card: abre a janela de ativação com as contas de agora, e o aviso some se ligou.
    ipcMain.on('buddy:setup', (e) => {
      if (e.sender !== win?.webContents) return
      syncAccounts()
      void offerIntegration(accounts, strings(lang())).then(syncIntegration)
    })

    const events = startEventServer((e) => {
      // Cada conta manda os próprios eventos: os bonecos seguem só a conta escolhida.
      if (!isFromAccount(e.config_dir, active?.dir ?? DEFAULT_DIR, DEFAULT_DIR)) return
      sessions.apply(e, Date.now())
      setCrew(sessions.crew(Date.now()))
    })
    setInterval(() => setCrew(sessions.crew(Date.now())), STALE_CHECK_MS).unref()
    app.on('before-quit', () => events.close())

    if (mock) {
      startMock(
        (u) => onUsage({ ...u, account: labelOf(active) }),
        setCrew,
        (s) => wanted().music && onMedia(s),
        (r) => wanted().meeting && onMeeting(r)
      )
    }
  })

  app.on('before-quit', () => tray?.destroy())
  app.on('window-all-closed', () => app.quit())
}
