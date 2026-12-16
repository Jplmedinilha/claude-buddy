import { ipcMain, screen, type BrowserWindow } from 'electron'
import { saveSettings, type Settings } from './settings'

/**
 * Cliques na área transparente passam para as janelas de trás; só o card captura o mouse.
 * O arrasto é manual (o main segue o cursor) porque regiões `app-region: drag` não emitem
 * eventos de mouse e quebrariam essa detecção.
 */
export function createMouseControl(win: BrowserWindow, settings: Settings): { apply(): void } {
  let interactive = false
  let dragTimer: NodeJS.Timeout | null = null

  const apply = (): void => {
    const ignore = settings.clickThrough || (!interactive && dragTimer == null)
    win.setIgnoreMouseEvents(ignore, { forward: true })
  }

  const stopDrag = (): void => {
    if (dragTimer == null) return
    clearInterval(dragTimer)
    dragTimer = null
    const [x, y] = win.getPosition()
    Object.assign(settings, { x, y })
    saveSettings(settings)
    apply()
  }

  ipcMain.on('buddy:interactive', (e, value: unknown) => {
    if (e.sender !== win.webContents || typeof value !== 'boolean') return
    interactive = value
    apply()
  })

  ipcMain.on('buddy:drag', (e, active: unknown) => {
    if (e.sender !== win.webContents || typeof active !== 'boolean') return
    if (!active) return stopDrag()
    if (settings.locked || dragTimer != null) return
    const cursor = screen.getCursorScreenPoint()
    const [wx, wy] = win.getPosition()
    const dx = cursor.x - wx
    const dy = cursor.y - wy
    dragTimer = setInterval(() => {
      if (win.isDestroyed()) return stopDrag()
      const p = screen.getCursorScreenPoint()
      win.setPosition(p.x - dx, p.y - dy)
    }, 16)
    apply()
  })

  apply()
  return { apply }
}
