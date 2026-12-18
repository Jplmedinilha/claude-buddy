import { app, BrowserWindow } from 'electron'
import { join } from 'node:path'
import { normalBounds } from './placement'
import type { Settings } from './settings'

/** O que o widget e a janelinha do voo têm em comum. `hash` escolhe a página (veja `main.tsx`). */
function transparentWindow(options: Electron.BrowserWindowConstructorOptions, hash?: string): BrowserWindow {
  const win = new BrowserWindow({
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
    },
    ...options
  })

  win.setAlwaysOnTop(true, 'screen-saver')

  if (!app.isPackaged) {
    win.webContents.on('console-message', (e) => console.log(`[renderer:${e.level}] ${e.message}`))
    win.webContents.on('did-fail-load', (_e, code, desc, url) => console.error('[renderer] falhou:', code, desc, url))
    win.webContents.on('render-process-gone', (_e, d) => console.error('[renderer] morreu:', d.reason))
  }

  // Links externos nunca abrem dentro do widget.
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))

  if (process.env.ELECTRON_RENDERER_URL) win.loadURL(process.env.ELECTRON_RENDERER_URL + (hash ? `#${hash}` : ''))
  else win.loadFile(join(__dirname, '../renderer/index.html'), { hash })

  return win
}

/** Abre no lugar do widget solto; no modo barra de tarefas, `createPlacement(...).apply()` a leva para a faixa. */
export function createWindow(settings: Settings): BrowserWindow {
  const win = transparentWindow(normalBounds(settings))
  win.setOpacity(settings.opacity)
  win.once('ready-to-show', () => win.showInactive())
  return win
}

/**
 * A janelinha que leva o boneco jogado pelos monitores: nunca pega o foco nem o mouse, e `toolbar` a tira do Alt+Tab.
 * Nasce escondida; quem a posiciona e mostra é `flight.ts`.
 */
export function createFlightWindow(): BrowserWindow {
  const win = transparentWindow({ width: 100, height: 100, focusable: false, type: 'toolbar' }, 'flight')
  win.setIgnoreMouseEvents(true)
  return win
}
