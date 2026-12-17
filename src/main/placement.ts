// Onde a janela fica nos dois modos: o widget solto (posição livre, salva em x/y) e a faixa presa em cima da barra de
// tarefas (só desliza para os lados, salva em taskbarRight). As contas ficam em `shared/taskbar.ts`.
import { screen, type BrowserWindow } from 'electron'
import { winFor, type Rect } from '../shared/layout'
import { dragStrip, findTaskbar, stripBounds, stripLayout, stripSize, trayEdge, type StripSize, type TaskbarRect } from '../shared/taskbar'
import { saveSettings, type Settings } from './settings'

const MARGIN = 16
/**
 * Clicar na barra de tarefas a traz para a frente de tudo, inclusive da faixa. A faixa volta para cima dela a cada meio
 * segundo (só no modo barra de tarefas): pôr a janela dentro da barra (`SetParent`) seria frágil com o Explorer.
 */
const ON_TOP_MS = 500
/**
 * A faixa só some depois de a tela cheia durar isso. O Windows pode dar um "sim" passageiro (ao abrir o menu da bandeja,
 * por exemplo), e cada um fazia a faixa sumir e voltar: uma piscada. Ao sair da tela cheia, ela volta na hora.
 */
export const FULLSCREEN_HIDE_MS = 1_500

const toRect = (r: Electron.Rectangle): Rect => ({ x: r.x, y: r.y, w: r.width, h: r.height })
const toBounds = (r: Rect): Electron.Rectangle => ({ x: r.x, y: r.y, width: r.w, height: r.h })

/** Posição salva do widget solto, presa dentro da área visível (o monitor pode ter sido desconectado). */
export function normalBounds(s: Settings): Electron.Rectangle {
  const { w: W, h: H } = winFor(s.maxBuddies)
  const area = (
    s.x == null || s.y == null ? screen.getPrimaryDisplay() : screen.getDisplayMatching({ x: s.x, y: s.y, width: W, height: H })
  ).workArea
  const x = s.x ?? area.x + area.width - W - MARGIN
  const y = s.y ?? area.y + area.height - H - MARGIN
  return {
    x: Math.min(Math.max(x, area.x), area.x + area.width - W),
    y: Math.min(Math.max(y, area.y), area.y + area.height - H),
    width: W,
    height: H
  }
}

/** A barra de tarefas do monitor principal e o tamanho da faixa nela (com a barra em cima, a faixa não sobe). */
function strip(settings: Settings): { taskbar: TaskbarRect; size: StripSize } {
  const display = screen.getPrimaryDisplay()
  const taskbar = findTaskbar(toRect(display.bounds), toRect(display.workArea))
  const layout = stripLayout(taskbar.h, display.scaleFactor, !settings.hideBuddy, !taskbar.top, settings.maxBuddies)
  return { taskbar, size: stripSize(layout) }
}

export interface Placement {
  /** Põe a janela no lugar e no tamanho do modo atual. */
  apply(): void
  /** Altura da barra de tarefas e se há espaço acima dela, no modo barra de tarefas; `null` no widget solto. */
  taskbar(): { height: number; roof: boolean } | null
  /** Arrastando: a janela vai para (x, y). No modo barra de tarefas, só na horizontal e sem sair da barra. */
  dragTo(x: number, y: number): void
  /** Fim do arrasto: salva a posição do modo atual. */
  drop(): void
  /** No modo barra de tarefas, põe a faixa de volta por cima da barra agora (sem esperar o próximo meio segundo). */
  raise(): void
  /**
   * Um app entrou ou saiu da tela cheia. A barra de tarefas some, e a faixa some junto, depois de `FULLSCREEN_HIDE_MS`;
   * ao sair, volta na hora.
   */
  setFullscreen(on: boolean): void
}

/**
 * `onDisplayChange`: a tela mudou (resolução, escala, barra de tarefas, monitor) e a faixa foi reposicionada.
 * `trayIcon`: onde está o ícone do app na bandeja, para a posição inicial da faixa.
 */
export function createPlacement(
  win: BrowserWindow,
  settings: Settings,
  onDisplayChange: () => void,
  trayIcon: () => Electron.Rectangle | null
): Placement {
  let timer: ReturnType<typeof setInterval> | undefined
  let fullscreen = false
  let hidden = false
  let fullscreenTimer: ReturnType<typeof setTimeout> | undefined

  const syncVisible = (): void => {
    const hide = settings.taskbar && fullscreen
    if (hide === hidden || win.isDestroyed()) return
    hidden = hide
    if (hide) win.hide()
    else win.showInactive()
  }

  const keepOnTop = (on: boolean): void => {
    clearInterval(timer)
    timer = on
      ? setInterval(() => {
          if (!win.isDestroyed() && win.isVisible()) win.moveTop()
        }, ON_TOP_MS)
      : undefined
  }

  const apply = (): void => {
    if (win.isDestroyed()) return
    if (settings.taskbar) {
      const { taskbar, size } = strip(settings)
      const icon = trayIcon()
      win.setBounds(toBounds(stripBounds(taskbar, size, settings.taskbarRight, trayEdge(taskbar, icon && toRect(icon)))))
    } else {
      win.setBounds(normalBounds(settings))
    }
    keepOnTop(settings.taskbar)
    syncVisible()
  }

  const onDisplay = (): void => {
    if (!settings.taskbar) return
    apply()
    onDisplayChange()
  }
  screen.on('display-metrics-changed', onDisplay)
  screen.on('display-added', onDisplay)
  screen.on('display-removed', onDisplay)
  win.once('closed', () => {
    keepOnTop(false)
    clearTimeout(fullscreenTimer)
    screen.off('display-metrics-changed', onDisplay)
    screen.off('display-added', onDisplay)
    screen.off('display-removed', onDisplay)
  })

  return {
    apply,
    taskbar: () => {
      if (!settings.taskbar) return null
      const { taskbar } = strip(settings)
      return { height: taskbar.h, roof: !taskbar.top }
    },
    dragTo: (x, y) => {
      if (!settings.taskbar) return win.setPosition(x, y)
      const { taskbar, size } = strip(settings)
      win.setBounds(toBounds(dragStrip(taskbar, size, x).bounds))
    },
    drop: () => {
      if (settings.taskbar) {
        const { taskbar, size } = strip(settings)
        settings.taskbarRight = win.getBounds().x - taskbar.x + size.pillRight
      } else {
        const [x, y] = win.getPosition()
        Object.assign(settings, { x, y })
      }
      saveSettings(settings)
    },
    raise: () => {
      if (settings.taskbar && !win.isDestroyed() && win.isVisible()) win.moveTop()
    },
    setFullscreen: (on) => {
      clearTimeout(fullscreenTimer)
      if (on && !fullscreen) {
        fullscreenTimer = setTimeout(() => {
          fullscreen = true
          syncVisible()
        }, FULLSCREEN_HIDE_MS)
        return
      }
      fullscreen = on
      syncVisible()
    }
  }
}
