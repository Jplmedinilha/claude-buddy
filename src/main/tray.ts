import { app, dialog, Menu, nativeImage, Tray, type BrowserWindow } from 'electron'
import { LANG_NAMES, LANGS, strings, type Lang, type Strings } from '../shared/i18n'
import type { SettingChange } from '../shared/prefs'
import type { UpdateItem } from '../shared/update'
import { FLAG_SIZE, flagBitmap } from './flags'
import { homedir } from 'node:os'
import { join } from 'node:path'
import type { Account } from '../shared/accounts'
import { hasCredentials } from './accounts'
import type { Settings } from './settings'
import { hasNode, installEverywhere, installGuardEverywhere, uninstallEverywhere, uninstallGuardEverywhere } from './integration'

/** Cópia do hook que o Claude Code executa (caminho fixo, também na versão portátil). */
export const hookFile = (): string => join(app.getPath('userData'), 'buddy-hook.js')
/** Cópia do filtro de dados pessoais, e ao lado dela o que ele procura (`buddy-guard.json`, lido a cada prompt). */
export const guardFile = (): string => join(app.getPath('userData'), 'buddy-guard.js')
export const guardConfigFile = (): string => join(app.getPath('userData'), 'buddy-guard.json')
/** O registro que o filtro grava ao lado dele, a cada prompt barrado (`LOG_NAME` no hook). */
export const guardLogFile = (): string => join(app.getPath('userData'), 'buddy-guard-log.jsonl')

/** Na versão portátil o exe roda de uma pasta temporária: o Windows precisa abrir o exe original. */
export const loginItem = (): { path?: string } =>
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

/**
 * Liga ou desliga o filtro de dados pessoais em todas as contas. Devolve se ele ficou ligado: sem contas ou sem o Node,
 * não liga. Conta que falha (settings.json inválido) aparece numa caixa; as outras ficam com o filtro.
 */
export function toggleGuard(on: boolean, accounts: readonly Account[], t: Strings, files = true): boolean {
  if (on && accounts.length === 0) {
    dialog.showErrorBox(t.noAccountsTitle, t.noAccountsText)
    return false
  }
  if (on && !hasNode()) {
    dialog.showErrorBox(t.noNodeTitle, t.noNodeText)
    return false
  }
  const r = on ? installGuardEverywhere(accounts, guardFile(), files) : uninstallGuardEverywhere(accounts)
  if (r.failed.length > 0) dialog.showErrorBox(t.guardFailedTitle, r.failed.map((f) => `${f.label}: ${f.message}`).join('\n\n'))
  return on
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

/**
 * Pede uma pasta de conta fora do home. Só aceita pasta com o login do Claude Code, e explica quando recusa. `parent` = a
 * janela de configurações, para o diálogo ficar preso a ela.
 */
export async function pickAccountFolder(t: Strings, parent?: BrowserWindow): Promise<string | null> {
  const options: Electron.OpenDialogOptions = {
    title: t.pickFolderTitle,
    defaultPath: homedir(),
    properties: ['openDirectory', 'showHiddenFiles']
  }
  const r = parent ? await dialog.showOpenDialog(parent, options) : await dialog.showOpenDialog(options)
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

/** O grupo de versões novas da bandeja: a versão instalada e, quando há uma nova, o que fazer com ela. */
export interface UpdateActions {
  /** Os itens de agora, no idioma escolhido: o menu é montado a cada abertura. */
  items(lang: Lang): UpdateItem[]
  /** Fecha, instala a versão baixada e reabre. */
  install(): void
  /** Abre a página do release da versão encontrada (modo manual; numa pasta protegida, avisa antes). */
  openRelease(): void
}

/**
 * Os itens de versão, ligados às ações. Procurar agora e a preferência ficam na tela de configurações; aqui, só o que pede
 * uma ação: instalar ou baixar a versão nova.
 */
function updateMenu(updates: UpdateActions, lang: Lang): Electron.MenuItemConstructorOptions[] {
  return updates.items(lang).flatMap((item): Electron.MenuItemConstructorOptions[] => {
    switch (item.id) {
      case 'current':
        return [{ label: menuText(item.label), enabled: false }]
      case 'install':
        return [{ label: item.label, click: () => updates.install() }]
      case 'download':
        return [{ label: item.label, click: () => updates.openRelease() }]
      default:
        return []
    }
  })
}

/** Na pasta protegida, a página do release só abre depois de explicar por que não dá para atualizar sozinho. */
export async function confirmProtected(t: Strings, parent?: BrowserWindow): Promise<boolean> {
  const options: Electron.MessageBoxOptions = {
    type: 'info',
    title: 'Claude Buddy',
    message: t.protectedTitle,
    detail: t.protectedNotice,
    buttons: [t.protectedOpen, t.cancel],
    defaultId: 0,
    cancelId: 1,
    noLink: true
  }
  const r = parent ? await dialog.showMessageBox(parent, options) : await dialog.showMessageBox(options)
  return r.response === 0
}

export interface TrayActions {
  /** Muda uma preferência: a mesma função da tela de configurações (salva, aplica e avisa as duas janelas). */
  set(change: SettingChange): void
  /** Consulta o uso do plano na hora. */
  refresh(): void
  /** Abre a tela de configurações (ou a traz para a frente). */
  openSettings(): void
  /** Põe a faixa da barra de tarefas de volta por cima da barra, na hora. */
  raise(): void
  /** O idioma dos textos agora (o escolhido, ou o do Windows). */
  lang(): Lang
  updates: UpdateActions
}

/**
 * O ícone da bandeja. O menu tem só o que se muda toda hora (modos, travar, esconder) e o atalho para a tela de
 * configurações, onde fica o resto. Clique duplo no ícone também abre a tela.
 */
export function createTray(settings: Readonly<Settings>, actions: TrayActions): Tray {
  const tray = new Tray(trayIcon())
  tray.setToolTip('Claude Buddy')

  const flags = Object.fromEntries(
    LANGS.map((l) => [l, nativeImage.createFromBitmap(flagBitmap(l), { width: FLAG_SIZE, height: FLAG_SIZE, scaleFactor: 2 })])
  ) as Record<Lang, Electron.NativeImage>

  /** "Idioma": cada idioma com a bandeirinha e o nome nele mesmo, para achar mesmo sem ler o idioma atual. */
  const languageItem = (lang: Lang): Electron.MenuItemConstructorOptions => ({
    // Os dois nomes: quem caiu no idioma errado acha o menu sem ler o outro.
    label: lang === 'en' ? 'Language / Idioma' : 'Idioma / Language',
    submenu: LANGS.map((l): Electron.MenuItemConstructorOptions => ({
      label: LANG_NAMES[l],
      icon: flags[l],
      type: 'radio',
      checked: lang === l,
      click: () => actions.set({ key: 'lang', value: l })
    }))
  })

  const toggle = (
    label: string,
    key: 'locked' | 'clickThrough' | 'hideBuddy',
    checked: boolean
  ): Electron.MenuItemConstructorOptions => ({
    label,
    type: 'checkbox',
    checked,
    click: (item) => actions.set({ key, value: item.checked })
  })

  const buildMenu = (): Menu => {
    const lang = actions.lang()
    const t = strings(lang)
    return Menu.buildFromTemplate([
      { label: t.settings, click: () => actions.openSettings() },
      languageItem(lang),
      { type: 'separator' },
      toggle(t.lock, 'locked', settings.locked),
      toggle(t.clickThrough, 'clickThrough', settings.clickThrough),
      {
        // Na faixa da barra de tarefas não há card para encolher.
        label: t.compact,
        type: 'checkbox',
        checked: settings.compact,
        enabled: !settings.taskbar,
        click: (item) => actions.set({ key: 'mode', value: item.checked ? 'compact' : 'normal' })
      },
      {
        label: t.taskbar,
        type: 'checkbox',
        checked: settings.taskbar,
        click: (item) => actions.set({ key: 'mode', value: item.checked ? 'taskbar' : settings.compact ? 'compact' : 'normal' })
      },
      toggle(t.hideBuddy, 'hideBuddy', settings.hideBuddy),
      { type: 'separator' },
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
  tray.on('double-click', () => actions.openSettings())
  tray.on('right-click', () => {
    const menu = buildMenu()
    menu.once('menu-will-show', raiseSoon)
    menu.once('menu-will-close', raiseSoon)
    tray.popUpContextMenu(menu)
  })
  return tray
}
