import { app, BrowserWindow, dialog, Menu, nativeImage, Tray } from 'electron'
import { PROTECTED_NOTICE, type UpdateItem } from '../shared/update'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { sameDir, type Account } from '../shared/accounts'
import { hasCredentials } from './accounts'
import { saveSettings, type Settings } from './settings'
import { hasNode, installEverywhere, integrationState, uninstallEverywhere } from './integration'

/** Cópia do hook que o Claude Code executa (caminho fixo, também na versão portátil). */
export const hookFile = (): string => join(app.getPath('userData'), 'buddy-hook.js')

/** Na versão portátil o exe roda de uma pasta temporária: o Windows precisa abrir o exe original. */
const loginItem = (): { path?: string } =>
  process.env.PORTABLE_EXECUTABLE_FILE ? { path: process.env.PORTABLE_EXECUTABLE_FILE } : {}

/** Liga ou desliga os hooks no settings.json de todas as contas do Claude Code. */
export function toggleIntegration(on: boolean, accounts: readonly Account[]): void {
  if (accounts.length === 0) {
    dialog.showErrorBox(
      'Nenhuma conta do Claude Code',
      'Não achei nenhuma pasta .claude com login. Entre no Claude Code pelo menos uma vez, ou use "Adicionar pasta…".'
    )
    return
  }
  if (on && !hasNode()) {
    dialog.showErrorBox(
      'Node.js não encontrado',
      'O hook do Claude Buddy roda com o Node.js. Instale o Node.js (nodejs.org), reinicie o Claude Buddy e tente de novo.'
    )
    return
  }
  const r = on ? installEverywhere(accounts, hookFile()) : uninstallEverywhere(accounts)
  if (r.failed.length > 0) {
    dialog.showErrorBox(
      'Não deu para alterar a integração em todas as contas',
      r.failed.map((f) => `${f.label}: ${f.message}`).join('\n\n')
    )
  }
  const done = accounts.filter((a) => !r.failed.some((f) => f.label === a.label)).map((a) => a.label)
  if (done.length === 0) return
  const backups = r.backups.length > 0 ? `\n\nBackup dos arquivos anteriores:\n${r.backups.join('\n')}` : ''
  void dialog.showMessageBox({
    type: 'info',
    title: 'Claude Buddy',
    message: `Integração com o Claude Code ${on ? 'ativada' : 'desativada'} em: ${done.join(', ')}.`,
    detail: `Sessões do Claude Code que já estavam abertas precisam ser reiniciadas.${backups}`
  })
}

let offering = false

/**
 * A janela de ativação, aberta pelo aviso do card: explica o que a integração faz e só liga com o "Ativar". Um clique a
 * mais no aviso com a janela aberta não abre outra.
 */
export async function offerIntegration(accounts: readonly Account[]): Promise<void> {
  if (offering) return
  offering = true
  try {
    const r = await dialog.showMessageBox({
      type: 'question',
      title: 'Claude Buddy',
      message: 'Ligar a integração com o Claude Code?',
      detail:
        'Os bonequinhos reagem ao que o Claude Code faz por meio de um hook. O Claude Buddy registra esse hook no settings.json ' +
        'de cada conta do Claude Code (com backup antes) e não mexe nos hooks que já estão lá.\n\n' +
        'Dá para desligar quando quiser em "Integração com o Claude Code", no menu da bandeja.',
      buttons: ['Ativar', 'Agora não'],
      defaultId: 0,
      cancelId: 1,
      noLink: true
    })
    if (r.response === 0) toggleIntegration(true, accounts)
  } finally {
    offering = false
  }
}

/** "&" vira atalho de teclado no menu do Windows; dobrado, aparece como texto. */
const menuText = (text: string): string => text.replaceAll('&', '&&')

/** Pede uma pasta de conta fora do home. Só aceita pasta com o login do Claude Code, e explica quando recusa. */
async function pickAccountFolder(): Promise<string | null> {
  const r = await dialog.showOpenDialog({
    title: 'Pasta de uma conta do Claude Code',
    defaultPath: homedir(),
    properties: ['openDirectory', 'showHiddenFiles']
  })
  const dir = r.canceled ? undefined : r.filePaths[0]
  if (!dir) return null
  if (hasCredentials(dir)) return dir
  dialog.showErrorBox(
    'Essa pasta não é de uma conta do Claude Code',
    `Não achei o arquivo .credentials.json em ${dir}.\n\nEscolha a pasta de configuração da conta (a mesma do CLAUDE_CONFIG_DIR). É nela que o Claude Code guarda o login, depois que você entra pelo menos uma vez.`
  )
  return null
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

/** O grupo de versões novas da bandeja (veja `shared/update.ts` e `main/updater.ts`). */
export interface UpdateActions {
  /** Os itens de agora: o menu é montado a cada abertura. */
  items(): UpdateItem[]
  /** A preferência "Procurar novas versões". */
  setEnabled(on: boolean): void
  /** Procura na hora e devolve o texto da caixa de diálogo. */
  checkNow(): Promise<{ message: string; detail?: string; error: boolean }>
  /** Fecha, instala a versão baixada e reabre. */
  install(): void
  /** Abre a página do release da versão encontrada (modo manual). */
  openRelease(): void
  /** Esta cópia está numa pasta que pede administrador para atualizar: avisa antes de abrir a página. */
  protectedCopy: boolean
}

/** Os itens de versão, ligados às ações. Ficam num grupo perto do fim, antes de "Sair". */
function updateMenu(updates: UpdateActions): Electron.MenuItemConstructorOptions[] {
  const openRelease = async (): Promise<void> => {
    if (updates.protectedCopy) {
      const r = await dialog.showMessageBox({
        type: 'info',
        title: 'Claude Buddy',
        message: 'Esta cópia não consegue se atualizar sozinha',
        detail: PROTECTED_NOTICE,
        buttons: ['Abrir a página da versão nova', 'Cancelar'],
        defaultId: 0,
        cancelId: 1,
        noLink: true
      })
      if (r.response !== 0) return
    }
    updates.openRelease()
  }
  return updates.items().map((item): Electron.MenuItemConstructorOptions => {
    switch (item.id) {
      case 'current':
        return { label: menuText(item.label), enabled: false }
      case 'enabled':
        return { label: item.label, type: 'checkbox', checked: item.checked, click: (mi) => updates.setEnabled(mi.checked) }
      case 'check':
        return {
          label: item.label,
          enabled: item.enabled,
          click: () =>
            void updates.checkNow().then((m) =>
              dialog.showMessageBox({ type: m.error ? 'warning' : 'info', title: 'Claude Buddy', message: m.message, detail: m.detail })
            )
        }
      case 'install':
        return { label: item.label, click: () => updates.install() }
      case 'download':
        return { label: item.label, click: () => void openRelease() }
    }
  })
}

export interface TrayActions {
  refresh(): void
  /** Reaplica o click-through depois de mudar a configuração. */
  applyMouse(): void
  /** Reenvia ao renderer as preferências que ele usa (trava, forçar animações). */
  sendPrefs(): void
  /** Liga, desliga ou reinicia a leitura do Windows (Spotify, Teams e tela cheia) conforme as configurações. */
  applyWatcher(): void
  /** Põe a janela no lugar e no tamanho do modo atual (widget solto ou faixa na barra de tarefas) e avisa o renderer. */
  applyPlacement(): void
  /** Procura as contas de novo e diz qual está ativa (o menu é montado a cada abertura). */
  accounts(): { list: Account[]; active: Account | null }
  /** Passa a acompanhar outra conta: dados novos, sessões zeradas. */
  switchAccount(account: Account): void
  /** Guarda uma pasta de conta de fora do home e passa para ela. */
  addAccount(dir: string): void
  /** A integração foi ligada ou desligada pelo menu: o aviso do card aparece ou some. */
  integrationChanged(): void
  updates: UpdateActions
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

  const accountItem = (list: Account[], active: Account | null): Electron.MenuItemConstructorOptions => ({
    label: 'Conta do Claude Code',
    submenu: [
      ...(list.length === 0 ? [{ label: 'Nenhuma conta encontrada', enabled: false }] : []),
      ...list.map(
        (acc): Electron.MenuItemConstructorOptions => ({
          // Duas pastas com o mesmo nome (uma adicionada de fora): o caminho desfaz a dúvida.
          label: menuText(list.filter((a) => a.label === acc.label).length > 1 ? `${acc.label} (${acc.dir})` : acc.label),
          type: 'radio',
          checked: !!active && sameDir(acc.dir, active.dir),
          click: () => actions.switchAccount(acc)
        })
      ),
      { type: 'separator' },
      {
        label: 'Adicionar pasta…',
        click: () =>
          void pickAccountFolder().then((dir) => {
            if (dir) actions.addAccount(dir)
          })
      }
    ]
  })

  // Montado a cada abertura: contas novas e o estado da integração (mudado por fora, com npm run hooks:*) sempre atuais.
  const buildMenu = (): Menu => {
    const { list, active } = actions.accounts()
    return Menu.buildFromTemplate([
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
        // Na faixa da barra de tarefas não há card para encolher.
        label: 'Modo compacto',
        type: 'checkbox',
        checked: settings.compact,
        enabled: !settings.taskbar,
        click: (item) => {
          update({ compact: item.checked })
          actions.sendPrefs()
        }
      },
      {
        label: 'Modo barra de tarefas',
        type: 'checkbox',
        checked: settings.taskbar,
        click: (item) => {
          update({ taskbar: item.checked })
          actions.applyPlacement()
          actions.applyWatcher()
        }
      },
      {
        label: 'Esconder boneco',
        type: 'checkbox',
        checked: settings.hideBuddy,
        click: (item) => {
          update({ hideBuddy: item.checked })
          // Na faixa, sem bonecos ela encolhe para só a pílula.
          actions.applyPlacement()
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
      accountItem(list, active),
      {
        // Marcado só com o hook em todas as contas; clicar com ele desmarcado instala em todas.
        label: 'Integração com o Claude Code',
        type: 'checkbox',
        checked: integrationState(list) === 'all',
        click: (item) => {
          toggleIntegration(item.checked, list)
          actions.integrationChanged()
        }
      },
      { label: 'Atualizar agora', click: () => actions.refresh() },
      { type: 'separator' },
      ...updateMenu(actions.updates),
      { type: 'separator' },
      { label: 'Sair', click: () => app.quit() }
    ])
  }

  tray.on('right-click', () => tray.popUpContextMenu(buildMenu()))
  return tray
}
