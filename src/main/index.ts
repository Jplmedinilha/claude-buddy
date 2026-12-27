import {
  app,
  ipcMain,
  nativeTheme,
  net,
  Notification,
  powerMonitor,
  screen,
  session,
  shell,
  type BrowserWindow,
  type Session,
  type Tray
} from 'electron'
import { autoUpdater } from 'electron-updater'
import { unlinkSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import type { CrewMember, MediaStatus, MeetingReading, MeetingState, MusicState, UsageSnapshot, WidgetPrefs } from '../shared/types'
import { hadSettingsFile, loadSettings, saveSettings } from './settings'
import { createWindow } from './window'
import {
  confirmProtected,
  createTray,
  guardConfigFile,
  guardFile,
  guardLogFile,
  hookFile,
  loginItem,
  offerIntegration,
  pickAccountFolder,
  toggleGuard,
  toggleIntegration
} from './tray'
import { createSettingsWindow, settingsBackground } from './settingsWindow'
import {
  guardByAccount,
  guardSalt,
  guardState,
  detectWithHook,
  hasNode,
  installEverywhere,
  readGuardBlocks,
  installGuardEverywhere,
  integrationState,
  refreshHookCopy,
  upgradeEverywhere,
  writeGuardConfig
} from './integration'
import { createMouseControl } from './mouse'
import { createPlacement, displayList, stripDisplay } from './placement'
import { mockUpdater, mockWorkdayClock, startMock } from './mock'
import { createUpdater, updateMode } from './updater'
import { checkMessage, INITIAL_UPDATE, isNewer, releasesUrl, updateItems, type UpdateMode } from '../shared/update'
import { langFor, strings, type Lang } from '../shared/i18n'
import {
  isSettingsAction,
  modeFlags,
  modeOf,
  parseSetting,
  type ResolvedTheme,
  type SettingChange,
  type SettingsView
} from '../shared/prefs'
import { usageAlerts, type AlertMemory } from '../shared/alerts'
import { startEventServer } from './events'
import { loadUsageCache, saveUsageCache } from './usageCache'
import { createRoutedFetch, createUsagePoller, credentialsPath, freshMemory, readToken, type FetchImpl, type PollMemory } from './usage'
import { findAccounts } from './accounts'
import { chooseAccount, isFromAccount, normalizeDir, sameDir, type Account } from '../shared/accounts'
import { sameCrew, SessionTracker, SHRED_MS } from '../shared/sessions'
import { GUARD_EVENT } from '../shared/types'
import { parseGuardTest } from '../shared/guard'
import { HEADPHONES_GRACE_MS, MusicTracker } from '../shared/music'
import { MEETING_GRACE_MS, MeetingTracker } from '../shared/meeting'
import { startMediaWatcher, type WatchFlags } from './media'
import { createFlightControl, type FlightControl } from './flight'

let win: BrowserWindow | null = null
/** O boneco jogado pela tela. */
let flight: FlightControl | null = null
/** A tela de configurações, quando aberta. */
let settingsWin: BrowserWindow | null = null
let tray: Tray | null = null // referência global para o GC não sumir com o ícone

let usage: UsageSnapshot = { status: 'loading', fiveHour: null, sevenDay: null, updatedAt: null }
let crew: CrewMember[] = [{ slot: 0, state: 'idle' }]
const sessions = new SessionTracker()
/** Confere de tempos em tempos as sessões paradas (3 min sem eventos → idle; 30 min → o boneco vai embora). */
const STALE_CHECK_MS = 15_000
/** De quanto em quanto tempo o vigia confere se a consulta do uso atrasou. */
const USAGE_WATCH_MS = 60_000
/** Depois de suspender ou bloquear a tela, a rede leva uns segundos para voltar. */
const RESUME_WAIT_MS = 10_000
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
  flight?.crew(crew)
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

// O mesmo id do instalador (electron-builder.yml): sem ele, a notificação do uso sai com o nome do Electron.
app.setAppUserModelId('dev.claudebuddy.widget')

if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  app.on('second-instance', () => win?.showInactive())

  app.whenReady().then(() => {
    const settings = loadSettings()
    sessions.setMax(settings.maxBuddies)
    refreshHookCopy(hookFile())
    win = createWindow(settings)
    /** O idioma escolhido na bandeja, ou o do Windows enquanto ninguém escolheu. */
    const lang = (): Lang => settings.lang ?? langFor(app.getPreferredSystemLanguages()[0] ?? app.getLocale())
    /** O tema escolhido, ou o do Windows com "Sistema". */
    const theme = (): ResolvedTheme =>
      settings.theme === 'system' ? (nativeTheme.shouldUseDarkColors ? 'dark' : 'light') : settings.theme
    const sendPrefs = (): void => {
      const { locked, forceMotion, hideBuddy, compact, alertAt, maxBuddies, clickThrough, workday, life, festive } = settings
      const prefs: WidgetPrefs = {
        locked,
        clickThrough,
        workday,
        life,
        festive,
        forceMotion,
        hideBuddy,
        compact,
        taskbar: place.taskbar(),
        lang: lang(),
        theme: theme(),
        alertAt,
        maxBuddies
      }
      // No mock, o expediente fica ligado (só no widget) e o relógio dele corre 1 h por minuto.
      if (mockClock) Object.assign(prefs, { workday: { ...workday, enabled: true }, clock: mockClock })
      send('buddy:prefs', prefs)
      pushSettings()
    }
    // A tela mudou com o modo barra de tarefas ligado: a faixa já foi reposicionada; a altura pode ter mudado.
    const place = createPlacement(win, settings, sendPrefs, () => tray?.getBounds() ?? null)
    place.apply()
    const mouse = createMouseControl(win, settings, place)
    /** Manda o estado de agora para a tela de configurações, se ela estiver aberta. */
    function pushSettings(): void {
      if (!settingsWin || settingsWin.isDestroyed()) return
      settingsWin.webContents.send('buddy:settings', settingsView())
    }
    /** Trocou de modo ou de largura (esconder o boneco muda a faixa): janela e renderer juntos. */
    const applyPlacement = (): void => {
      place.apply()
      sendPrefs()
    }
    /** Quais barras já passaram do alerta (para a notificação avisar só uma vez). */
    let alerted: AlertMemory = null
    const onUsage = (u: UsageSnapshot): void => {
      send('buddy:usage', (usage = u))
      const r = usageAlerts(u, settings.alertAt, alerted)
      alerted = r.seen
      if (!settings.notify || r.fire.length === 0 || !Notification.isSupported()) return
      const t = strings(lang())
      const body = r.fire
        .map((w) => (w === 'session' ? t.alertSession(settings.alertAt) : t.alertWeek(settings.alertAt)))
        .join('\n')
      new Notification({ title: t.alertTitle, body }).show()
    }
    const mock = process.env.BUDDY_MOCK === '1'
    const mockClock = mock ? mockWorkdayClock(Date.now()) : null

    let poller: ReturnType<typeof createUsagePoller> | null = null
    /**
     * O que cada conta já sabe (números, erros seguidos, próxima consulta, pausa pedida pelo servidor). Voltar para uma
     * conta mostra os números dela na hora e não consulta antes do combinado: consultar a cada troca levava ao 429. Os
     * números e a pausa ficam também em disco, para valer depois de reiniciar o computador.
     */
    const usageFile = join(app.getPath('userData'), 'usage-cache.json')
    const memories = mock ? new Map<string, PollMemory>() : loadUsageCache(usageFile)
    /**
     * Sessão do Chromium só para a saída direta, sem o proxy do sistema. Criada na primeira consulta; se o `setProxy`
     * falhar, tenta de novo na próxima.
     */
    let direct: Promise<Session> | null = null
    const directFetch: FetchImpl = async (url, init) => {
      direct ??= (async () => {
        const s = session.fromPartition('buddy-usage-direct')
        await s.setProxy({ mode: 'direct' })
        return s
      })().catch((err: unknown) => {
        direct = null
        throw err
      })
      return (await direct).fetch(url, init)
    }
    // A rede do Chromium nos dois caminhos, não o fetch do Node: ela confia nos certificados do Windows. Numa rede
    // corporativa que inspeciona o TLS, o fetch do Node falha (SELF_SIGNED_CERT_IN_CHAIN). Primeiro direto; se não chegar
    // à Anthropic, pelo proxy do sistema (a página HTML de bloqueio do proxy conta como falha). Fica no caminho que funcionou.
    const usageFetch = createRoutedFetch({ system: net.fetch, direct: directFetch })
    const memoryOf = (acc: Account): PollMemory => {
      const key = normalizeDir(acc.dir)
      let m = memories.get(key)
      if (!m) memories.set(key, (m = freshMemory()))
      return m
    }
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
        fetchUsage: usageFetch,
        onSnapshot: (u) => {
          onUsage({ ...u, account: labelOf(acc) })
          if (u.status === 'ok' || u.status === 'limited') saveUsageCache(usageFile, memories)
        },
        memory: acc ? memoryOf(acc) : undefined
      })
    }
    /** Passa a seguir outra conta: zera as sessões (os bonecos eram da outra) e consulta o uso na hora. */
    const switchTo = (acc: Account | null): void => {
      if (sameAccount(acc, active)) return
      active = acc
      alerted = null
      sessions.reset()
      setCrew(sessions.crew(Date.now()))
      startPoller()
    }
    /** Hook instalado por versão antiga: liga o `async`, para o Claude Code não esperar por ele a cada ferramenta. */
    const upgradeHooksIn = (list: readonly Account[]): void => {
      for (const f of upgradeEverywhere(list).failed) console.warn('[contas] falha ao atualizar o hook em', f.label)
    }
    /**
     * Com o filtro ligado, ele precisa estar em todas as contas (e na versão deste app). Idempotente: conta já certa não é
     * regravada nem ganha backup.
     */
    const ensureGuardIn = (list: readonly Account[]): void => {
      if (!settings.guard.enabled || list.length === 0) return
      // O filtro vem ligado na primeira instalação: sem o Node, o hook só daria erro a cada prompt. Confere o Node só
      // quando falta instalar em alguma conta (abrir o `node` leva até 1 s em máquina com antivírus corporativo).
      if (guardState(list) !== 'all' && !hasNode()) {
        console.warn('[filtro] sem o Node no PATH: o filtro não foi instalado')
        return
      }
      // Também registra (ou tira) o `PreToolUse` dos arquivos sensíveis em quem veio de uma versão sem ele.
      const r = installGuardEverywhere(list, guardFile(), settings.guard.files)
      for (const f of r.failed) console.warn('[filtro] falha ao instalar em', f.label)
    }
    /** O sal do código "eu revisei": o que já está em `buddy-guard.json` (ou um novo), mantido enquanto o app roda. */
    const salt = guardSalt(guardConfigFile())
    const writeGuard = (): void => {
      const { enabled, kinds, files, mode, redact, review } = settings.guard
      if (enabled) writeGuardConfig(guardConfigFile(), { kinds, lang: lang(), files, mode, copy: redact, review, salt })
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
      upgradeHooksIn(added)
      ensureGuardIn(added)
      // A pasta salva sumiu: segue a primeira disponível, sem apagar a preferência (ela volta quando a pasta voltar).
      const chosen = chooseAccount(accounts, settings.account, DEFAULT_DIR)
      if (!sameAccount(chosen, active)) switchTo(chosen)
      // Passou de uma conta para várias (ou o contrário): o nome aparece ou some no card.
      else if (labelOf(active) !== usage.account) onUsage({ ...usage, account: labelOf(active) })
      // Mudada por fora (npm run hooks:*, conta nova): o aviso acompanha a cada procura.
      syncIntegration()
      pushSettings()
    }
    accounts = findAccounts(homedir(), settings.extraAccounts)
    upgradeHooksIn(accounts)
    writeGuard()
    ensureGuardIn(accounts)
    active = chooseAccount(accounts, settings.account, DEFAULT_DIR)
    syncIntegration()
    startPoller()
    setInterval(syncAccounts, ACCOUNTS_CHECK_MS).unref()

    // O vigia: a consulta combinada não pode se perder. Depois de suspender (ou desbloquear a tela), o timer pode ter
    // atrasado; espera a rede voltar antes de conferir.
    setInterval(() => poller?.check(), USAGE_WATCH_MS).unref()
    const checkSoon = (): void => void setTimeout(() => poller?.check(), RESUME_WAIT_MS)
    powerMonitor.on('resume', checkSoon)
    powerMonitor.on('unlock-screen', checkSoon)
    app.on('before-quit', () => poller?.stop())
    let watcher: ReturnType<typeof startMediaWatcher> | null = null
    let watching: WatchFlags = { music: false, meeting: false, fullscreen: false, windows: false }
    // O último pedido de janelas: quando o watcher é trocado, o novo recebe o mesmo pedido.
    let windowsAsk = false
    // Escondido, ninguém vê o fone: não lê o Spotify. A reunião continua: a luz "no ar" fica no card.
    // Tela cheia só importa para a faixa da barra de tarefas (ela some junto com a barra).
    const wanted = (): WatchFlags => ({
      music: settings.music && !settings.hideBuddy,
      meeting: settings.meeting,
      fullscreen: settings.taskbar,
      // Só o boneco jogado precisa das janelas, e só se ele pode ser jogado e está à vista.
      windows: settings.life.poke && !settings.clickThrough && !settings.hideBuddy
    })
    /** Liga ou desliga a varredura das janelas (a jogada do boneco usa); a posição chega em `windows`. */
    const watchWindows = (on: boolean): void => {
      windowsAsk = on
      watcher?.watchWindows(on)
    }
    const toss = createFlightControl({ win, watchWindows })
    flight = toss
    toss.crew(crew)
    app.on('before-quit', toss.stop)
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
      // Um processo só para as quatro leituras: mudou o que ler, reinicia com as flags novas.
      // No mock, o processo só lê as janelas: música e reunião vêm do mock.
      const run: WatchFlags = mock ? { music: false, meeting: false, fullscreen: false, windows: want.windows } : want
      const same =
        run.music === watching.music &&
        run.meeting === watching.meeting &&
        run.fullscreen === watching.fullscreen &&
        run.windows === watching.windows
      if (same) return
      watching = run
      watcher?.stop()
      watcher =
        run.music || run.meeting || run.fullscreen || run.windows
          ? startMediaWatcher(run, { media: onMedia, meeting: onMeeting, fullscreen: place.setFullscreen, windows: toss.windows })
          : null
      if (windowsAsk) watcher?.watchWindows(true)
    }
    applyWatcher()
    app.on('before-quit', () => watcher?.stop())

    // Versões novas: só no app empacotado (em npm run dev não há o que atualizar), ou falso no modo mock.
    const mode: UpdateMode = !app.isPackaged
      ? 'auto'
      : updateMode({
          portableFile: process.env.PORTABLE_EXECUTABLE_FILE,
          appDir: dirname(process.execPath),
          fs: { writeFileSync, unlinkSync }
        })
    const updates =
      app.isPackaged || mock
        ? createUpdater({
            updater: mock ? mockUpdater() : autoUpdater,
            mode,
            enabled: settings.checkUpdates,
            openExternal: (url) => void shell.openExternal(url),
            onChange: () => pushSettings()
          })
        : null
    app.on('before-quit', () => updates?.stop())
    /** Passa a acompanhar outra conta, guardada como a escolhida. */
    const chooseAccountDir = (dir: string): void => {
      const acc = accounts.find((a) => sameDir(a.dir, dir))
      if (!acc) return
      settings.account = acc.dir
      saveSettings(settings)
      switchTo(acc)
    }
    /** Guarda uma pasta de conta de fora do home e passa para ela. */
    const addAccount = (dir: string): void => {
      // Uma pasta do home escolhida pelo diálogo já está na lista: não precisa ser guardada.
      const known = [...accounts.map((a) => a.dir), ...settings.extraAccounts].some((d) => sameDir(d, dir))
      if (!known) settings.extraAccounts.push(dir)
      settings.account = dir
      saveSettings(settings)
      syncAccounts()
    }

    /**
     * Muda uma preferência, venha da bandeja ou da tela de configurações: salva, aplica no que depende dela e avisa as duas
     * janelas (o `sendPrefs` do fim também atualiza a tela).
     */
    const applySetting = (c: SettingChange): void => {
      const t = strings(lang())
      switch (c.key) {
        case 'lang':
          settings.lang = c.value
          // O filtro avisa no idioma do app.
          writeGuard()
          break
        case 'theme':
          settings.theme = c.value
          if (settingsWin && !settingsWin.isDestroyed()) settingsWin.setBackgroundColor(settingsBackground(theme()))
          break
        case 'mode':
          Object.assign(settings, modeFlags(c.value, settings.compact))
          saveSettings(settings)
          applyPlacement()
          applyWatcher()
          return
        case 'opacity':
          settings.opacity = c.value
          win?.setOpacity(c.value)
          break
        case 'alertAt':
          settings.alertAt = c.value
          alerted = null
          break
        case 'maxBuddies':
          settings.maxBuddies = c.value
          saveSettings(settings)
          sessions.setMax(c.value)
          setCrew(sessions.crew(Date.now()))
          // A janela do widget (ou a faixa) muda de largura.
          applyPlacement()
          return
        case 'account':
          chooseAccountDir(c.value)
          pushSettings()
          return
        case 'taskbarDisplay': {
          // Só um monitor ligado agora; escolher o que já está em uso não muda nada.
          if (!screen.getAllDisplays().some((d) => d.id === c.value) || stripDisplay(settings).id === c.value) return
          settings.taskbarDisplay = c.value
          // A posição salva é medida a partir da ponta da barra do outro monitor: no novo, a faixa começa no lugar padrão.
          delete settings.taskbarRight
          saveSettings(settings)
          applyPlacement()
          return
        }
        case 'clickThrough':
          settings.clickThrough = c.value
          saveSettings(settings)
          mouse.apply()
          applyWatcher()
          // O widget também precisa saber: sem click-through, os bonecos ganham área clicável.
          sendPrefs()
          return
        case 'workday':
          settings.workday = c.value
          break
        case 'festive':
          settings.festive = c.value
          break
        case 'life':
          settings.life = c.value
          applyWatcher()
          break
        case 'hideBuddy':
          settings.hideBuddy = c.value
          saveSettings(settings)
          // Na faixa, sem bonecos ela encolhe para só a pílula.
          applyPlacement()
          applyWatcher()
          return
        case 'music':
        case 'meeting':
          settings[c.key] = c.value
          saveSettings(settings)
          applyWatcher()
          pushSettings()
          return
        case 'checkUpdates':
          settings.checkUpdates = c.value
          updates?.setEnabled(c.value)
          break
        case 'startWithWindows':
          app.setLoginItemSettings({ openAtLogin: c.value, ...loginItem() })
          pushSettings()
          return
        case 'integration':
          syncAccounts()
          toggleIntegration(c.value, accounts, t)
          syncIntegration()
          pushSettings()
          return
        case 'guard': {
          let enabled = c.value.enabled
          if (enabled !== settings.guard.enabled) {
            syncAccounts()
            // Sem contas ou sem o Node, não liga (a caixa de erro explica).
            enabled = toggleGuard(enabled, accounts, t, c.value.files)
          } else if (enabled && c.value.files !== settings.guard.files) {
            // Os arquivos sensíveis são um hook a mais (`PreToolUse`): ligar ou desligar regrava o settings.json das contas.
            syncAccounts()
            toggleGuard(true, accounts, t, c.value.files)
          }
          settings.guard = { ...c.value, enabled }
          saveSettings(settings)
          // Os tipos valem no próximo prompt: o hook lê a configuração a cada vez.
          writeGuard()
          pushSettings()
          return
        }
        default:
          settings[c.key] = c.value
      }
      saveSettings(settings)
      sendPrefs()
    }

    const openRelease = async (parent?: BrowserWindow): Promise<void> => {
      if (mode === 'protected' && !(await confirmProtected(strings(lang()), parent))) return
      updates?.openRelease()
    }

    function settingsView(): SettingsView {
      return {
        lang: lang(),
        theme: settings.theme,
        resolvedTheme: theme(),
        startWithWindows: app.getLoginItemSettings(loginItem()).openAtLogin,
        mode: modeOf(settings),
        locked: settings.locked,
        clickThrough: settings.clickThrough,
        opacity: settings.opacity,
        alertAt: settings.alertAt,
        notify: settings.notify,
        hideBuddy: settings.hideBuddy,
        maxBuddies: settings.maxBuddies,
        forceMotion: settings.forceMotion,
        music: settings.music,
        meeting: settings.meeting,
        accounts: accounts.map((a) => ({ dir: a.dir, label: a.label })),
        account: active?.dir ?? null,
        integration: accounts.length > 0 ? integrationState(accounts) : 'none',
        guard: settings.guard,
        guardAccounts: guardByAccount(accounts),
        guardBlocks: readGuardBlocks(guardLogFile()),
        workday: settings.workday,
        life: settings.life,
        festive: settings.festive,
        taskbar: settings.taskbar,
        displays: displayList(),
        taskbarDisplay: stripDisplay(settings).id,
        version: app.getVersion(),
        newsHighlight,
        updates: {
          packaged: !!updates,
          manual: mode !== 'auto',
          enabled: settings.checkUpdates,
          state: updates?.state() ?? INITIAL_UPDATE
        }
      }
    }

    const openSettings = (): void => {
      if (settingsWin && !settingsWin.isDestroyed()) {
        if (settingsWin.isMinimized()) settingsWin.restore()
        settingsWin.focus()
        pushSettings()
        return
      }
      syncAccounts()
      settingsWin = createSettingsWindow(theme())
      settingsWin.on('closed', () => (settingsWin = null))
    }

    // ---------- novidades da versão ----------
    // Primeira abertura depois de atualizar: avisa uma vez e destaca as novidades na tela de configurações até ela ser
    // aberta. Quem veio de uma versão sem `lastSeenVersion` também conta (o arquivo já existia); a 1ª instalação, não.
    // No dev nada disso roda: a pasta de dados é a mesma do app instalado e gravaria a versão vista por ele.
    let newsHighlight = false
    if (app.isPackaged) {
      const current = app.getVersion()
      const updated = settings.lastSeenVersion ? isNewer(current, settings.lastSeenVersion) : hadSettingsFile()
      if (updated) {
        newsHighlight = true
        if (settings.notify && Notification.isSupported()) {
          const note = new Notification({ title: 'Claude Buddy', body: strings(lang()).newsInstalled(current) })
          note.on('click', () => openSettings())
          note.show()
        }
      }
      if (settings.lastSeenVersion !== current) {
        settings.lastSeenVersion = current
        saveSettings(settings)
      }
    }

    tray = createTray(settings, {
      set: applySetting,
      refresh: () => poller?.refresh(),
      openSettings,
      raise: place.raise,
      lang,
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
        install: () => updates?.install(),
        openRelease: () => void openRelease()
      }
    })

    // O tema do Windows mudou: com "Sistema", o widget e a tela acompanham.
    nativeTheme.on('updated', () => {
      if (settings.theme !== 'system') return
      if (settingsWin && !settingsWin.isDestroyed()) settingsWin.setBackgroundColor(settingsBackground(theme()))
      sendPrefs()
    })

    // ---------- tela de configurações ----------
    // Cada pedido confere que veio da tela (não do widget nem de outra página) e passa por `parseSetting`.
    const fromSettings = (e: Electron.IpcMainEvent | Electron.IpcMainInvokeEvent): boolean =>
      !!settingsWin && !settingsWin.isDestroyed() && e.sender === settingsWin.webContents
    ipcMain.on('buddy:settings-ready', (e) => {
      if (!fromSettings(e)) return
      pushSettings()
      // A tela já abriu uma vez com as novidades destacadas: da próxima vez, não destaca mais.
      newsHighlight = false
    })
    ipcMain.on('buddy:set', (e, raw: unknown) => {
      if (!fromSettings(e)) return
      const change = parseSetting(raw)
      if (change) applySetting(change)
    })
    ipcMain.on('buddy:settings-action', (e, action: unknown) => {
      if (!fromSettings(e) || !isSettingsAction(action)) return
      const parent = settingsWin ?? undefined
      if (action === 'addAccount') {
        void pickAccountFolder(strings(lang()), parent).then((dir) => {
          if (dir) addAccount(dir)
        })
      } else if (action === 'installUpdate') updates?.install()
      // O show segue as preferências como um marco de verdade (fogos e comemoração); quem decide é o widget.
      else if (action === 'previewShow') send('buddy:show', 'finale')
      else if (action === 'openReleases') void shell.openExternal(releasesUrl())
      else if (action === 'retryGuard') {
        // Conta que falhou (settings.json inválido) e foi corrigida: instala de novo, com a mesma caixa de erro de ligar.
        syncAccounts()
        if (settings.guard.enabled) toggleGuard(true, accounts, strings(lang()), settings.guard.files)
        pushSettings()
      }
      else void openRelease(parent)
    })
    // O texto do teste fica só na memória deste pedido: não é guardado nem logado.
    ipcMain.handle('buddy:guard-test', (e, raw: unknown) => {
      const text = parseGuardTest(raw)
      if (!fromSettings(e) || text === null) return null
      try {
        const { kinds, mode, review } = settings.guard
        return detectWithHook(text, { kinds, mode, review, salt })
      } catch (err) {
        console.warn('[filtro] falha ao testar o texto:', err instanceof Error ? err.message : String(err))
        return null
      }
    })
    ipcMain.handle('buddy:check-updates', async (e) => {
      if (!fromSettings(e)) return null
      if (!updates) return { message: strings(lang()).devNoUpdates, error: false }
      const outcome = await updates.checkNow()
      return { ...checkMessage(outcome, app.getVersion(), mode, updates.state(), lang()), error: outcome.kind === 'error' }
    })

    // Sem posição salva, a faixa começa colada à bandeja: o ícone só tem lugar depois de criado (e o Windows demora um
    // pouco para posicioná-lo).
    if (settings.taskbar && settings.taskbarRight === undefined) {
      place.apply()
      setTimeout(() => settings.taskbarRight === undefined && place.apply(), 1000)
    }

    // Painel de debug: ver a tela de configurações como depois de atualizar.
    ipcMain.on('buddy:news', (e) => {
      if (e.sender !== win?.webContents) return
      newsHighlight = true
      if (settingsWin && !settingsWin.isDestroyed()) settingsWin.close()
      openSettings()
    })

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
      void offerIntegration(accounts, strings(lang())).then(() => {
        syncIntegration()
        pushSettings()
      })
    })

    const events = startEventServer((e) => {
      // Cada conta manda os próprios eventos: os bonecos seguem só a conta escolhida.
      if (!isFromAccount(e.config_dir, active?.dir ?? DEFAULT_DIR, DEFAULT_DIR)) return
      // O Claude Code está em uso: o uso está mudando, e a próxima consulta vem mais cedo.
      poller?.nudge()
      sessions.apply(e, Date.now())
      setCrew(sessions.crew(Date.now()))
      // A fragmentadora acaba sozinha (o Claude Code não manda nada depois de um prompt barrado): sem esperar a conferida
      // de 15 s.
      if (e.hook_event_name === GUARD_EVENT) {
        setTimeout(() => setCrew(sessions.crew(Date.now())), SHRED_MS + 50)
        // O contador da tela de configurações sobe na hora (o hook já anotou o bloqueio antes de avisar).
        pushSettings()
      }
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
