import { app, BrowserWindow, dialog, Menu, nativeImage, Tray } from 'electron'
import { join } from 'node:path'
import { saveSettings, type Settings } from './settings'
import { hasNode, installIntegration, isIntegrationInstalled, settingsPath, uninstallIntegration } from './integration'

/** Cópia do hook que o Claude Code executa (caminho fixo, também na versão portátil). */
export const hookFile = (): string => join(app.getPath('userData'), 'buddy-hook.js')

/** Na versão portátil o exe roda de uma pasta temporária: o Windows precisa abrir o exe original. */
const loginItem = (): { path?: string } =>
  process.env.PORTABLE_EXECUTABLE_FILE ? { path: process.env.PORTABLE_EXECUTABLE_FILE } : {}

/** Liga ou desliga os hooks no settings.json do Claude Code. Devolve o estado final. */
function toggleIntegration(on: boolean): boolean {
  const file = settingsPath()
  if (on && !hasNode()) {
    dialog.showErrorBox(
      'Node.js não encontrado',
      'O hook do Claude Buddy roda com o Node.js. Instale o Node.js (nodejs.org), reinicie o Claude Buddy e tente de novo.'
    )
    return false
  }
  try {
    const r = on ? installIntegration(file, hookFile()) : uninstallIntegration(file)
    const backup = r.backup ? `\n\nBackup do arquivo anterior: ${r.backup}` : ''
    void dialog.showMessageBox({
      type: 'info',
      title: 'Claude Buddy',
      message: on ? 'Integração com o Claude Code ativada.' : 'Integração com o Claude Code desativada.',
      detail: `Sessões do Claude Code que já estavam abertas precisam ser reiniciadas.${backup}`
    })
    return on
  } catch (err) {
    dialog.showErrorBox('Não deu para alterar a integração', err instanceof Error ? err.message : String(err))
    return !on
  }
}

/** Ícone 32x32 desenhado em código: carinha redonda laranja com óculos escuros. */
function trayIcon(): Electron.NativeImage {
  const size = 32
  const buf = Buffer.alloc(size * size * 4) // BGRA
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = x - 15.5
      const dy = y - 16.5
      if (dx * dx + dy * dy > 14 * 14) continue
      const glasses = y >= 12 && y <= 16 && Math.abs(dx) >= 2 && Math.abs(dx) <= 10
      const [r, g, b] = glasses ? [30, 36, 48] : [217, 119, 87]
      buf.set([b, g, r, 255], (y * size + x) * 4)
    }
  }
  return nativeImage.createFromBitmap(buf, { width: size, height: size, scaleFactor: 2 })
}

export interface TrayActions {
  refresh(): void
  /** Reaplica o click-through depois de mudar a configuração. */
  applyMouse(): void
  /** Reenvia ao renderer as preferências que ele usa (trava, forçar animações). */
  sendPrefs(): void
  /** Liga, desliga ou reinicia a leitura do Windows (Spotify e Teams) conforme as configurações. */
  applyWatcher(): void
}

export function createTray(win: BrowserWindow, settings: Settings, actions: TrayActions): Tray {
  const tray = new Tray(trayIcon())
  tray.setToolTip('Claude Buddy')

  const update = (patch: Partial<Settings>): void => {
    Object.assign(settings, patch)
    saveSettings(settings)
  }

  const opacityItem = (value: number): Electron.MenuItemConstructorOptions => ({
    label: `${value * 100}%`,
    type: 'radio',
    checked: settings.opacity === value,
    click: () => {
      win.setOpacity(value)
      update({ opacity: value })
    }
  })

  tray.setContextMenu(
    Menu.buildFromTemplate([
      {
        label: 'Travar posição',
        type: 'checkbox',
        checked: settings.locked,
        click: (item) => {
          update({ locked: item.checked })
          actions.sendPrefs()
        }
      },
      {
        label: 'Modo click-through',
        type: 'checkbox',
        checked: settings.clickThrough,
        click: (item) => {
          update({ clickThrough: item.checked })
          actions.applyMouse()
        }
      },
      {
        label: 'Modo compacto',
        type: 'checkbox',
        checked: settings.compact,
        click: (item) => {
          update({ compact: item.checked })
          actions.sendPrefs()
        }
      },
      {
        label: 'Esconder boneco',
        type: 'checkbox',
        checked: settings.hideBuddy,
        click: (item) => {
          update({ hideBuddy: item.checked })
          actions.sendPrefs()
          actions.applyWatcher()
        }
      },
      { label: 'Opacidade', submenu: [1, 0.8, 0.6].map(opacityItem) },
      {
        label: 'Forçar animações',
        type: 'checkbox',
        checked: settings.forceMotion,
        click: (item) => {
          update({ forceMotion: item.checked })
          actions.sendPrefs()
        }
      },
      {
        label: 'Reagir à música',
        type: 'checkbox',
        checked: settings.music,
        click: (item) => {
          update({ music: item.checked })
          actions.applyWatcher()
        }
      },
      {
        label: 'Reagir a reuniões',
        type: 'checkbox',
        checked: settings.meeting,
        click: (item) => {
          update({ meeting: item.checked })
          actions.applyWatcher()
        }
      },
      {
        label: 'Iniciar com o Windows',
        type: 'checkbox',
        checked: app.getLoginItemSettings(loginItem()).openAtLogin,
        click: (item) => app.setLoginItemSettings({ openAtLogin: item.checked, ...loginItem() })
      },
      {
        // shortcut: o estado é lido ao abrir o app; mudanças por fora (npm run hooks:*) só aparecem depois de reiniciar.
        label: 'Integração com o Claude Code',
        type: 'checkbox',
        checked: isIntegrationInstalled(settingsPath()),
        click: (item) => {
          item.checked = toggleIntegration(item.checked)
        }
      },
      { label: 'Atualizar agora', click: () => actions.refresh() },
      { type: 'separator' },
      { label: 'Sair', click: () => app.quit() }
    ])
  )
  return tray
}
