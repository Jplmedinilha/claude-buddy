import { app, BrowserWindow } from 'electron'
import { join } from 'node:path'
import { normalBounds } from './placement'
import type { Settings } from './settings'

/** Abre no lugar do widget solto; no modo barra de tarefas, `createPlacement(...).apply()` a leva para a faixa. */
export function createWindow(settings: Settings): BrowserWindow {
  const win = new BrowserWindow({
    ...normalBounds(settings),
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
