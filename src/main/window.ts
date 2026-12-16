import { app, BrowserWindow, screen } from 'electron'
import { join } from 'node:path'
import { WIN } from '../shared/layout'
import type { Settings } from './settings'

const W = WIN.w
const H = WIN.h
const MARGIN = 16

/** Posição salva, presa dentro da área visível (o monitor pode ter sido desconectado). */
function placement(s: Settings): { x: number; y: number } {
  const area = (
    s.x == null || s.y == null
      ? screen.getPrimaryDisplay()
      : screen.getDisplayMatching({ x: s.x, y: s.y, width: W, height: H })
  ).workArea
  const x = s.x ?? area.x + area.width - W - MARGIN
  const y = s.y ?? area.y + area.height - H - MARGIN
  return {
    x: Math.min(Math.max(x, area.x), area.x + area.width - W),
    y: Math.min(Math.max(y, area.y), area.y + area.height - H)
  }
}

export function createWindow(settings: Settings): BrowserWindow {
  const win = new BrowserWindow({
    width: W,
    height: H,
    ...placement(settings),
    transparent: true,
    backgroundColor: '#00000000',
    frame: false,
    resizable: false,
    maximizable: false,
    minimizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    hasShadow: false,
    show: false,
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  })

  win.setAlwaysOnTop(true, 'screen-saver')
  win.setOpacity(settings.opacity)
  win.once('ready-to-show', () => win.showInactive())

  if (!app.isPackaged) {
    win.webContents.on('console-message', (e) => console.log(`[renderer:${e.level}] ${e.message}`))
    win.webContents.on('did-fail-load', (_e, code, desc, url) => console.error('[renderer] falhou:', code, desc, url))
    win.webContents.on('render-process-gone', (_e, d) => console.error('[renderer] morreu:', d.reason))
  }

  // Links externos nunca abrem dentro do widget.
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))

  if (process.env.ELECTRON_RENDERER_URL) win.loadURL(process.env.ELECTRON_RENDERER_URL)
  else win.loadFile(join(__dirname, '../renderer/index.html'))

  return win
}
