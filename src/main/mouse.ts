import { ipcMain, screen, type BrowserWindow } from 'electron'
import type { Placement } from './placement'
import type { Settings } from './settings'

/**
 * Cliques na área transparente passam para as janelas de trás; só o card (ou a pílula da faixa) captura o mouse.
 * O arrasto é manual (o main segue o cursor) porque regiões `app-region: drag` não emitem
 * eventos de mouse e quebrariam essa detecção.
 */
export function createMouseControl(
  win: BrowserWindow,
  settings: Settings,
  place: Pick<Placement, 'dragTo' | 'drop'>
): { apply(): void } {
  let interactive = false
  /**
   * Sobre o aviso da integração, que precisa de clique mesmo no click-through. Separado de `interactive` porque o aviso
   * fica dentro do card: sair dele para o card não pode desligar o do card.
   */
  let always = false
  let dragTimer: NodeJS.Timeout | null = null

  const apply = (): void => {
    const ignore = !always && (settings.clickThrough || (!interactive && dragTimer == null))
    win.setIgnoreMouseEvents(ignore, { forward: true })
  }

  const stopDrag = (): void => {
    if (dragTimer == null) return
    clearInterval(dragTimer)
    dragTimer = null
    place.drop()
    apply()
  }

  ipcMain.on('buddy:interactive', (e, value: unknown) => {
    if (e.sender !== win.webContents || typeof value !== 'boolean') return
    interactive = value
    apply()
  })

  ipcMain.on('buddy:interactive-always', (e, value: unknown) => {
    if (e.sender !== win.webContents || typeof value !== 'boolean') return
    always = value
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
      place.dragTo(p.x - dx, p.y - dy)
    }, 16)
    apply()
  })

  apply()
  return { apply }
}
