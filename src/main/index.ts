import { app, ipcMain, powerMonitor, type BrowserWindow, type Tray } from 'electron'
import type { CrewMember, MediaStatus, MeetingReading, MeetingState, MusicState, UsageSnapshot } from '../shared/types'
import { loadSettings } from './settings'
import { createWindow } from './window'
import { createTray, hookFile } from './tray'
import { refreshHookCopy } from './integration'
import { createMouseControl } from './mouse'
import { startMock } from './mock'
import { startEventServer } from './events'
import { createUsagePoller } from './usage'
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

function send(channel: string, value: unknown): void {
  if (win && !win.isDestroyed()) win.webContents.send(channel, value)
}

function setCrew(next: CrewMember[]): void {
  if (sameCrew(next, crew)) return
  crew = next
  send('buddy:crew', crew)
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
    const mouse = createMouseControl(win, settings)
    const sendPrefs = (): void => {
      const { locked, forceMotion, hideBuddy, compact } = settings
      send('buddy:prefs', { locked, forceMotion, hideBuddy, compact })
    }
    const onUsage = (u: UsageSnapshot): void => send('buddy:usage', (usage = u))
    const mock = process.env.BUDDY_MOCK === '1'
    const poller = mock ? null : createUsagePoller({ onSnapshot: onUsage })
    // Depois de suspender, o timer pode estar atrasado: consulta logo ao voltar.
    powerMonitor.on('resume', () => poller?.refresh())
    app.on('before-quit', () => poller?.stop())
    let watcher: { stop(): void } | null = null
    let watching: WatchFlags = { music: false, meeting: false }
    // Escondido, ninguém vê o fone: não lê o Spotify. A reunião continua: a luz "no ar" fica no card.
    const wanted = (): WatchFlags => ({ music: settings.music && !settings.hideBuddy, meeting: settings.meeting })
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
      // Um processo só para as duas leituras: mudou o que ler, reinicia com as flags novas.
      if (mock || (want.music === watching.music && want.meeting === watching.meeting)) return
      watching = want
      watcher?.stop()
      watcher = want.music || want.meeting ? startMediaWatcher(want, { media: onMedia, meeting: onMeeting }) : null
    }
    applyWatcher()
    app.on('before-quit', () => watcher?.stop())
    tray = createTray(win, settings, { refresh: () => poller?.refresh(), applyMouse: mouse.apply, sendPrefs, applyWatcher })

    ipcMain.on('buddy:ready', (e) => {
      if (e.sender !== win?.webContents) return
      sendPrefs()
      send('buddy:usage', usage)
      send('buddy:crew', crew)
      send('buddy:music', musicSent)
      send('buddy:meeting', meetingSent)
    })

    const events = startEventServer((e) => {
      sessions.apply(e, Date.now())
      setCrew(sessions.crew(Date.now()))
    })
    setInterval(() => setCrew(sessions.crew(Date.now())), STALE_CHECK_MS).unref()
    app.on('before-quit', () => events.close())

    if (mock) {
      startMock(
        onUsage,
        setCrew,
        (s) => wanted().music && onMedia(s),
        (r) => wanted().meeting && onMeeting(r)
      )
    }
  })

  app.on('before-quit', () => tray?.destroy())
  app.on('window-all-closed', () => app.quit())
}
