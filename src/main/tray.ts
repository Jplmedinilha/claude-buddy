import { app, BrowserWindow, dialog, Menu, nativeImage, Tray } from 'electron'
import { LANG_NAMES, LANGS, strings, type Lang, type Strings } from '../shared/i18n'
import type { UpdateItem } from '../shared/update'
import { FLAG_SIZE, flagBitmap } from './flags'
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
export function toggleIntegration(on: boolean, accounts: readonly Account[], t: Strings): void {
  if (accounts.length === 0) {
    dialog.showErrorBox(t.noAccountsTitle, t.noAccountsText)
    return
  }
  if (on && !hasNode()) {
    dialog.showErrorBox(t.noNodeTitle, t.noNodeText)
    return
  }
  const r = on ? installEverywhere(accounts, hookFile()) : uninstallEverywhere(accounts)
  if (r.failed.length > 0) {
    dialog.showErrorBox(t.integrationFailedTitle, r.failed.map((f) => `${f.label}: ${f.message}`).join('\n\n'))
  }
  const done = accounts.filter((a) => !r.failed.some((f) => f.label === a.label)).map((a) => a.label)
  if (done.length === 0) return
  const backups = r.backups.length > 0 ? t.backups(r.backups.join('\n')) : ''
  void dialog.showMessageBox({
    type: 'info',
    title: 'Claude Buddy',
    message: t.integrationDone(on, done.join(', ')),
    detail: `${t.integrationRestart}${backups}`
  })
}

let offering = false

/**
 * A janela de ativação, aberta pelo aviso do card: explica o que a integração faz e só liga com o "Ativar". Um clique a
 * mais no aviso com a janela aberta não abre outra.
 */
export async function offerIntegration(accounts: readonly Account[], t: Strings): Promise<void> {
  if (offering) return
  offering = true
  try {
    const r = await dialog.showMessageBox({
      type: 'question',
      title: 'Claude Buddy',
      message: t.offerTitle,
      detail: t.offerDetail,
      buttons: [t.offerYes, t.offerNo],
      defaultId: 0,
      cancelId: 1,
      noLink: true
    })
    if (r.response === 0) toggleIntegration(true, accounts, t)
  } finally {
    offering = false
  }
}

/** "&" vira atalho de teclado no menu do Windows; dobrado, aparece como texto. */
const menuText = (text: string): string => text.replaceAll('&', '&&')

/** Pede uma pasta de conta fora do home. Só aceita pasta com o login do Claude Code, e explica quando recusa. */
async function pickAccountFolder(t: Strings): Promise<string | null> {
  const r = await dialog.showOpenDialog({
    title: t.pickFolderTitle,
    defaultPath: homedir(),
    properties: ['openDirectory', 'showHiddenFiles']
  })
  const dir = r.canceled ? undefined : r.filePaths[0]
  if (!dir) return null
  if (hasCredentials(dir)) return dir
  dialog.showErrorBox(t.notAccountTitle, t.notAccountText(dir))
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
  /** Os itens de agora, no idioma escolhido: o menu é montado a cada abertura. */
  items(lang: Lang): UpdateItem[]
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
function updateMenu(updates: UpdateActions, lang: Lang): Electron.MenuItemConstructorOptions[] {
  const t = strings(lang)
  const openRelease = async (): Promise<void> => {
    if (updates.protectedCopy) {
      const r = await dialog.showMessageBox({
        type: 'info',
        title: 'Claude Buddy',
        message: t.protectedTitle,
        detail: t.protectedNotice,
        buttons: [t.protectedOpen, t.cancel],
        defaultId: 0,
        cancelId: 1,
        noLink: true
      })
      if (r.response !== 0) return
    }
    updates.openRelease()
  }
  return updates.items(lang).map((item): Electron.MenuItemConstructorOptions => {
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
  /** Põe a faixa da barra de tarefas de volta por cima da barra, na hora. */
  raise(): void
  /** O idioma dos textos agora (o escolhido, ou o do Windows). */
  lang(): Lang
  /** Escolheu outro idioma na bandeja: salva e avisa o renderer. */
  setLang(lang: Lang): void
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

  const flags = Object.fromEntries(
    LANGS.map((l) => [l, nativeImage.createFromBitmap(flagBitmap(l), { width: FLAG_SIZE, height: FLAG_SIZE, scaleFactor: 2 })])
  ) as Record<Lang, Electron.NativeImage>

  /** "Idioma": cada idioma com a bandeirinha e o nome nele mesmo, para achar mesmo sem ler o idioma atual. */
  const languageItem = (lang: Lang): Electron.MenuItemConstructorOptions => ({
    // Os dois nomes: quem caiu no idioma errado acha o menu sem ler o outro.
    label: lang === 'en' ? 'Language / Idioma' : 'Idioma / Language',
    submenu: LANGS.map(
      (l): Electron.MenuItemConstructorOptions => ({
        label: LANG_NAMES[l],
        icon: flags[l],
        type: 'radio',
        checked: actions.lang() === l,
        click: () => actions.setLang(l)
      })
    )
  })

  const accountItem = (list: Account[], active: Account | null, t: Strings): Electron.MenuItemConstructorOptions => ({
    label: t.account,
    submenu: [
      ...(list.length === 0 ? [{ label: t.noAccountFound, enabled: false }] : []),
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
        label: t.addFolder,
        click: () =>
          void pickAccountFolder(t).then((dir) => {
            if (dir) actions.addAccount(dir)
          })
      }
    ]
  })

  // Montado a cada abertura: contas novas e o estado da integração (mudado por fora, com npm run hooks:*) sempre atuais.
  const buildMenu = (): Menu => {
    const { list, active } = actions.accounts()
    const lang = actions.lang()
    const t = strings(lang)
    return Menu.buildFromTemplate([
      languageItem(lang),
      { type: 'separator' },
      {
        label: t.lock,
        type: 'checkbox',
        checked: settings.locked,
        click: (item) => {
          update({ locked: item.checked })
          actions.sendPrefs()
        }
      },
      {
        label: t.clickThrough,
        type: 'checkbox',
        checked: settings.clickThrough,
        click: (item) => {
          update({ clickThrough: item.checked })
          actions.applyMouse()
        }
      },
      {
        // Na faixa da barra de tarefas não há card para encolher.
        label: t.compact,
        type: 'checkbox',
        checked: settings.compact,
        enabled: !settings.taskbar,
        click: (item) => {
          update({ compact: item.checked })
          actions.sendPrefs()
        }
      },
      {
        label: t.taskbar,
        type: 'checkbox',
        checked: settings.taskbar,
        click: (item) => {
          update({ taskbar: item.checked })
          actions.applyPlacement()
          actions.applyWatcher()
        }
      },
      {
        label: t.hideBuddy,
        type: 'checkbox',
        checked: settings.hideBuddy,
        click: (item) => {
          update({ hideBuddy: item.checked })
          // Na faixa, sem bonecos ela encolhe para só a pílula.
          actions.applyPlacement()
          actions.applyWatcher()
        }
      },
      { label: t.opacity, submenu: [1, 0.8, 0.6].map(opacityItem) },
      {
        label: t.forceMotion,
        type: 'checkbox',
        checked: settings.forceMotion,
        click: (item) => {
          update({ forceMotion: item.checked })
          actions.sendPrefs()
        }
      },
      {
        label: t.music,
        type: 'checkbox',
        checked: settings.music,
        click: (item) => {
          update({ music: item.checked })
          actions.applyWatcher()
        }
      },
      {
        label: t.meeting,
        type: 'checkbox',
        checked: settings.meeting,
        click: (item) => {
          update({ meeting: item.checked })
          actions.applyWatcher()
        }
      },
      {
        label: t.startWithWindows,
        type: 'checkbox',
        checked: app.getLoginItemSettings(loginItem()).openAtLogin,
        click: (item) => app.setLoginItemSettings({ openAtLogin: item.checked, ...loginItem() })
      },
      accountItem(list, active, t),
      {
        // Marcado só com o hook em todas as contas; clicar com ele desmarcado instala em todas.
        label: t.integration,
        type: 'checkbox',
        checked: integrationState(list) === 'all',
        click: (item) => {
          toggleIntegration(item.checked, list, t)
          actions.integrationChanged()
        }
      },
      { label: t.refresh, click: () => actions.refresh() },
      { type: 'separator' },
      ...updateMenu(actions.updates, lang),
      { type: 'separator' },
      { label: t.quit, click: () => app.quit() }
    ])
  }

  // Clicar no ícone é clicar na barra de tarefas: o Windows a traz para a frente e ela cobre a faixa. Sem isso, a faixa só
  // voltava no próximo meio segundo, ao abrir e de novo ao fechar o menu: piscava.
  const raiseSoon = (): void => {
    actions.raise()
    setTimeout(actions.raise, 150)
  }
  tray.on('click', raiseSoon)
  tray.on('right-click', () => {
    const menu = buildMenu()
    menu.once('menu-will-show', raiseSoon)
    menu.once('menu-will-close', raiseSoon)
    tray.popUpContextMenu(menu)
  })
  return tray
}
