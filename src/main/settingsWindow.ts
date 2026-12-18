import { app, BrowserWindow } from 'electron'
import { join } from 'node:path'
import type { ResolvedTheme } from '../shared/prefs'

/** O fundo antes de o React desenhar, para a janela não piscar branca no tema escuro (o mesmo `--bg` de styles.css). */
const BACKGROUND: Record<ResolvedTheme, string> = { dark: '#1f1e1d', light: '#faf9f5' }

/**
 * A janela de configurações: uma janela comum do Windows (com moldura e na barra de tarefas), que carrega o mesmo
 * renderer do widget em `#settings`. Mesmo preload e mesmas proteções do widget; o main confere que cada pedido vem dela.
 */
export function createSettingsWindow(theme: ResolvedTheme): BrowserWindow {
  const win = new BrowserWindow({
    width: 760,
    height: 720,
    minWidth: 640,
    minHeight: 420,
    title: 'Claude Buddy',
    backgroundColor: BACKGROUND[theme],
    autoHideMenuBar: true,
    maximizable: false,
    fullscreenable: false,
    show: false,
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  })
  win.setMenu(null)
  win.once('ready-to-show', () => win.show())
  // Nada abre nem navega dentro dela: os links vão para o navegador pelo main.
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  win.webContents.on('will-navigate', (e) => e.preventDefault())

  if (!app.isPackaged) {
    win.webContents.on('console-message', (e) => console.log(`[settings:${e.level}] ${e.message}`))
  }

  if (process.env.ELECTRON_RENDERER_URL) void win.loadURL(`${process.env.ELECTRON_RENDERER_URL}#settings`)
  else void win.loadFile(join(__dirname, '../renderer/index.html'), { hash: 'settings' })
  return win
}

/** Fundo da janela ao trocar de tema com ela aberta. */
export const settingsBackground = (theme: ResolvedTheme): string => BACKGROUND[theme]
