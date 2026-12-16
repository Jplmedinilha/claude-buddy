import { app, ipcMain, powerMonitor, type BrowserWindow, type Tray } from 'electron'
import type { BuddyState, MediaStatus, MusicState, UsageSnapshot } from '../shared/types'
import { loadSettings } from './settings'
import { createWindow } from './window'
import { createTray, hookFile } from './tray'
import { refreshHookCopy } from './integration'
import { createMouseControl } from './mouse'
import { startMock } from './mock'
import { startEventServer } from './events'
import { createUsagePoller } from './usage'
import { SessionTracker } from '../shared/sessions'
import { HEADPHONES_GRACE_MS, MusicTracker } from '../shared/music'
import { startMediaWatcher } from './media'

let win: BrowserWindow | null = null
let tray: Tray | null = null // referência global para o GC não sumir com o ícone

let usage: UsageSnapshot = { status: 'loading', fiveHour: null, sevenDay: null, updatedAt: null }
let state: BuddyState = 'idle'
const sessions = new SessionTracker()
/** Confere de tempos em tempos se a sessão ficou parada (3 min sem eventos → idle). */
const STALE_CHECK_MS = 15_000
const music = new MusicTracker()
let musicSent: MusicState = music.state(0)
let graceTimer: ReturnType<typeof setTimeout> | undefined

function send(channel: string, value: unknown): void {
  if (win && !win.isDestroyed()) win.webContents.send(channel, value)
}

function setState(next: BuddyState): void {
  if (next === state) return
  state = next
  send('buddy:state', state)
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
    // Escondido, ninguém vê o fone: não lê o Spotify.
    const applyMusic = (): void => {
      const on = settings.music && !settings.hideBuddy
      if (on && !mock) watcher ??= startMediaWatcher(onMedia)
      if (on) return
      watcher?.stop()
      watcher = null
      clearTimeout(graceTimer)
      music.reset()
      sendMusic()
    }
    applyMusic()
    app.on('before-quit', () => watcher?.stop())
    tray = createTray(win, settings, { refresh: () => poller?.refresh(), applyMouse: mouse.apply, sendPrefs, applyMusic })

    ipcMain.on('buddy:ready', (e) => {
      if (e.sender !== win?.webContents) return
      sendPrefs()
      send('buddy:usage', usage)
      send('buddy:state', state)
      send('buddy:music', musicSent)
    })

    const events = startEventServer((e) => {
      sessions.apply(e, Date.now())
      setState(sessions.current(Date.now()))
    })
    setInterval(() => setState(sessions.current(Date.now())), STALE_CHECK_MS).unref()
    app.on('before-quit', () => events.close())

    if (mock) startMock(onUsage, setState, (s) => settings.music && !settings.hideBuddy && onMedia(s))
  })

  app.on('before-quit', () => tray?.destroy())
  app.on('window-all-closed', () => app.quit())
}
