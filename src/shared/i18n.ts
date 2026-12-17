/**
 * Textos do app em português e inglês. O main (bandeja e caixas de diálogo) e o renderer (card e pílula) leem daqui o
 * idioma escolhido na bandeja. Sem escolha, vale o do Windows: português se ele estiver em português, senão inglês.
 */

export const LANGS = ['pt', 'en'] as const
export type Lang = (typeof LANGS)[number]

/** Locale das datas ("seg." / "Mon"). */
export const LOCALE: Record<Lang, string> = { pt: 'pt-BR', en: 'en-US' }

/** O idioma de um locale do sistema (`pt-BR`, `pt-PT`, `en-US`…): português fica português, o resto vira inglês. */
export const langFor = (locale: string | undefined): Lang => (locale?.toLowerCase().startsWith('pt') ? 'pt' : 'en')

export const isLang = (v: unknown): v is Lang => typeof v === 'string' && (LANGS as readonly string[]).includes(v)

/** O nome de cada idioma no próprio idioma, como aparece no menu "Idioma". */
export const LANG_NAMES: Record<Lang, string> = { pt: 'Português', en: 'English' }

const pt = {
  // ---------- bandeja ----------
  language: 'Idioma',
  lock: 'Travar posição',
  clickThrough: 'Modo click-through',
  compact: 'Modo compacto',
  taskbar: 'Modo barra de tarefas',
  hideBuddy: 'Esconder boneco',
  opacity: 'Opacidade',
  forceMotion: 'Forçar animações',
  music: 'Reagir à música',
  meeting: 'Reagir a reuniões',
  startWithWindows: 'Iniciar com o Windows',
  account: 'Conta do Claude Code',
  noAccountFound: 'Nenhuma conta encontrada',
  addFolder: 'Adicionar pasta…',
  integration: 'Integração com o Claude Code',
  refresh: 'Atualizar agora',
  quit: 'Sair',

  // ---------- integração ----------
  noAccountsTitle: 'Nenhuma conta do Claude Code',
  noAccountsText: 'Não achei nenhuma pasta .claude com login. Entre no Claude Code pelo menos uma vez, ou use "Adicionar pasta…".',
  noNodeTitle: 'Node.js não encontrado',
  noNodeText: 'O hook do Claude Buddy roda com o Node.js. Instale o Node.js (nodejs.org), reinicie o Claude Buddy e tente de novo.',
  integrationFailedTitle: 'Não deu para alterar a integração em todas as contas',
  integrationDone: (on: boolean, accounts: string): string =>
    `Integração com o Claude Code ${on ? 'ativada' : 'desativada'} em: ${accounts}.`,
  integrationRestart: 'Sessões do Claude Code que já estavam abertas precisam ser reiniciadas.',
  backups: (files: string): string => `\n\nBackup dos arquivos anteriores:\n${files}`,
  offerTitle: 'Ligar a integração com o Claude Code?',
  offerDetail:
    'Os bonequinhos reagem ao que o Claude Code faz por meio de um hook. O Claude Buddy registra esse hook no settings.json ' +
    'de cada conta do Claude Code (com backup antes) e não mexe nos hooks que já estão lá.\n\n' +
    'Dá para desligar quando quiser em "Integração com o Claude Code", no menu da bandeja.',
  offerYes: 'Ativar',
  offerNo: 'Agora não',

  // ---------- contas ----------
  pickFolderTitle: 'Pasta de uma conta do Claude Code',
  notAccountTitle: 'Essa pasta não é de uma conta do Claude Code',
  notAccountText: (dir: string): string =>
    `Não achei o arquivo .credentials.json em ${dir}.\n\nEscolha a pasta de configuração da conta (a mesma do ` +
    'CLAUDE_CONFIG_DIR). É nela que o Claude Code guarda o login, depois que você entra pelo menos uma vez.',

  // ---------- versões ----------
  checkUpdates: 'Procurar novas versões',
  checking: 'Procurando versão nova…',
  downloading: (v: string): string => `Baixando a versão ${v}…`,
  checkNow: 'Procurar versão nova agora',
  installVersion: (v: string): string => `Reiniciar e instalar a versão ${v}`,
  downloadVersion: (v: string): string => `Baixar a versão ${v}`,
  checkFailed: 'Não deu para procurar versão nova.',
  latest: (current: string): string => `Você já está na versão mais nova (${current}).`,
  available: (v: string): string => `A versão ${v} está disponível.`,
  availableDetail: (v: string): string => `Use "Baixar a versão ${v}" no menu da bandeja.`,
  ready: (v: string): string => `A versão ${v} já foi baixada.`,
  readyDetail: (v: string): string => `Use "Reiniciar e instalar a versão ${v}" no menu da bandeja, ou feche o app.`,
  downloadingDetail: (v: string): string =>
    `Quando terminar, o menu da bandeja mostra "Reiniciar e instalar a versão ${v}". Se você não clicar, ela instala quando o app fechar.`,
  devNoUpdates: 'Só a versão instalada procura versões novas.',
  protectedTitle: 'Esta cópia não consegue se atualizar sozinha',
  protectedNotice:
    'Esta cópia está numa pasta que pede administrador para atualizar. Desinstale-a e instale a versão nova, que fica na sua ' +
    'pasta de usuário e se atualiza sozinha.',
  protectedOpen: 'Abrir a página da versão nova',
  cancel: 'Cancelar',

  // ---------- card e pílula ----------
  usage: 'Uso do Claude',
  session: 'Sessão atual',
  week: 'Esta semana',
  loading: 'Carregando…',
  noData: 'Sem dados',
  dragToMove: 'Arraste para mover',
  setupWarning: '⚠ Integração desligada',
  setupHint: 'A integração com o Claude Code está desligada: os bonequinhos não veem suas sessões. Clique para ativar.',
  resetUnknown: 'Reset desconhecido',
  resets: (when: string): string => `Reseta ${when}`,
  todayAt: (time: string): string => `às ${time}`,
  nowMinutes: (min: number): string => `Agora: ${min} min de 5 h`,
  nowHours: (h: number, min: number): string => `Agora: ${h} h ${min} min de 5 h`,
  nowDay: (day: number): string => `Agora: dia ${day} de 7`,
  problems: {
    'no-token': { title: 'Sem login do Claude Code', text: 'Entre no Claude Code para ver seu uso aqui.', note: 'Sem login' },
    auth: { title: 'Login expirado', text: 'Abra o Claude Code para renovar o login.', note: 'Login expirado' },
    error: { title: 'Sem conexão com o Claude', text: 'Tentando de novo em instantes.', note: 'Desatualizado' }
  },
  updatedAt: (note: string, when: string): string => `${note} · atualizado ${when}`,
  withAccount: (text: string, account: string): string => `${text} · conta ${account}`,
  inMeeting: 'Em reunião no Teams',
  cameraOn: 'câmera ligada',

  settings: 'Configurações…',
  settingsTitle: 'Configurações do Claude Buddy',
  secGeneral: 'Geral',
  secWidget: 'Widget',
  secBuddies: 'Bonecos',
  secAccount: 'Claude Code',
  secUpdates: 'Versões',
  theme: 'Tema',
  themeSystem: 'Sistema',
  themeDark: 'Escuro',
  themeLight: 'Claro',
  mode: 'Modo',
  modeNormal: 'Normal',
  modeCompact: 'Compacto',
  modeTaskbar: 'Barra de tarefas',
  clickThroughHint: 'Os cliques atravessam o widget. Desligue para arrastar.',
  alertAt: 'Alerta de uso',
  alertHint: 'As barras ficam vermelhas acima deste valor.',
  notify: 'Notificar quando passar do alerta',
  notifyHint: 'Uma notificação do Windows quando a sessão ou a semana passam do alerta.',
  showBuddies: 'Mostrar bonecos',
  maxBuddies: 'Máximo de bonecos',
  maxBuddiesHint: 'Um por sessão do Claude Code aberta.',
  maxBuddiesWarning:
    'Mais de 3 bonecos usam mais CPU e memória para desenhar e deixam o widget mais largo. Em computadores mais lentos, ' +
    'prefira 3 ou menos.',
  forceMotionHint: 'Anda e pula mesmo com os efeitos de animação do Windows desligados.',
  musicHint: 'Fone e dança quando o Spotify está tocando.',
  meetingHint: 'Luz "no ar", headset e webcam quando o Teams está em reunião.',
  integrationHint: 'Os bonecos reagem ao Claude Code por um hook no settings.json de cada conta.',
  integrationAll: 'Ligada em todas as contas',
  integrationSome: 'Ligada só em algumas contas',
  integrationNone: 'Desligada',
  version: (v: string): string => `Versão ${v}`,
  updatesHint: 'Procura no GitHub a cada 6 horas e instala quando o app fecha.',
  alertTitle: 'Uso do Claude',
  alertSession: (pct: number): string => `A sessão atual passou de ${pct}%.`,
  alertWeek: (pct: number): string => `O uso da semana passou de ${pct}%.`
}

export type Strings = typeof pt

const en: Strings = {
  language: 'Language',
  lock: 'Lock position',
  clickThrough: 'Click-through mode',
  compact: 'Compact mode',
  taskbar: 'Taskbar mode',
  hideBuddy: 'Hide buddies',
  opacity: 'Opacity',
  forceMotion: 'Force animations',
  music: 'React to music',
  meeting: 'React to meetings',
  startWithWindows: 'Start with Windows',
  account: 'Claude Code account',
  noAccountFound: 'No account found',
  addFolder: 'Add folder…',
  integration: 'Claude Code integration',
  refresh: 'Refresh usage now',
  quit: 'Quit',

  noAccountsTitle: 'No Claude Code account',
  noAccountsText: 'No .claude folder with a login was found. Sign in to Claude Code at least once, or use "Add folder…".',
  noNodeTitle: 'Node.js not found',
  noNodeText: 'The Claude Buddy hook runs on Node.js. Install Node.js (nodejs.org), restart Claude Buddy and try again.',
  integrationFailedTitle: 'Could not change the integration in every account',
  integrationDone: (on, accounts) => `Claude Code integration turned ${on ? 'on' : 'off'} for: ${accounts}.`,
  integrationRestart: 'Claude Code sessions that were already open need to be restarted.',
  backups: (files) => `\n\nBackups of the previous files:\n${files}`,
  offerTitle: 'Turn on the Claude Code integration?',
  offerDetail:
    'The buddies react to what Claude Code does through a hook. Claude Buddy adds that hook to the settings.json of each ' +
    'Claude Code account (backing it up first) and leaves the hooks already there alone.\n\n' +
    'You can turn it off anytime under "Claude Code integration" in the tray menu.',
  offerYes: 'Turn on',
  offerNo: 'Not now',

  pickFolderTitle: 'Claude Code account folder',
  notAccountTitle: 'This folder is not a Claude Code account',
  notAccountText: (dir) =>
    `No .credentials.json file was found in ${dir}.\n\nPick the account's config folder (the same as CLAUDE_CONFIG_DIR). ` +
    'That is where Claude Code keeps the login, once you sign in at least once.',

  checkUpdates: 'Check for new versions',
  checking: 'Checking for a new version…',
  downloading: (v) => `Downloading version ${v}…`,
  checkNow: 'Check for a new version now',
  installVersion: (v) => `Restart and install version ${v}`,
  downloadVersion: (v) => `Download version ${v}`,
  checkFailed: 'Could not check for a new version.',
  latest: (current) => `You're on the latest version (${current}).`,
  available: (v) => `Version ${v} is available.`,
  availableDetail: (v) => `Use "Download version ${v}" in the tray menu.`,
  ready: (v) => `Version ${v} has already been downloaded.`,
  readyDetail: (v) => `Use "Restart and install version ${v}" in the tray menu, or quit the app.`,
  downloadingDetail: (v) =>
    `When it's done, the tray menu shows "Restart and install version ${v}". If you don't click it, it installs when the app quits.`,
  devNoUpdates: 'Only the installed app checks for new versions.',
  protectedTitle: "This copy can't update itself",
  protectedNotice:
    'This copy is in a folder that needs administrator rights to update. Uninstall it and install the new version, which ' +
    'lives in your user folder and updates itself.',
  protectedOpen: "Open the new version's page",
  cancel: 'Cancel',

  usage: 'Claude usage',
  session: 'Current session',
  week: 'This week',
  loading: 'Loading…',
  noData: 'No data',
  dragToMove: 'Drag to move',
  setupWarning: '⚠ Integration off',
  setupHint: "The Claude Code integration is off: the buddies can't see your sessions. Click to turn it on.",
  resetUnknown: 'Reset unknown',
  resets: (when) => `Resets ${when}`,
  todayAt: (time) => `at ${time}`,
  nowMinutes: (min) => `Now: ${min} min of 5 h`,
  nowHours: (h, min) => `Now: ${h} h ${min} min of 5 h`,
  nowDay: (day) => `Now: day ${day} of 7`,
  problems: {
    'no-token': { title: 'Not signed in to Claude Code', text: 'Sign in to Claude Code to see your usage here.', note: 'Not signed in' },
    auth: { title: 'Login expired', text: 'Open Claude Code to renew the login.', note: 'Login expired' },
    error: { title: 'No connection to Claude', text: 'Retrying shortly.', note: 'Out of date' }
  },
  updatedAt: (note, when) => `${note} · updated ${when}`,
  withAccount: (text, account) => `${text} · account ${account}`,
  inMeeting: 'In a Teams meeting',
  cameraOn: 'camera on',

  settings: 'Settings…',
  settingsTitle: 'Claude Buddy settings',
  secGeneral: 'General',
  secWidget: 'Widget',
  secBuddies: 'Buddies',
  secAccount: 'Claude Code',
  secUpdates: 'Versions',
  theme: 'Theme',
  themeSystem: 'System',
  themeDark: 'Dark',
  themeLight: 'Light',
  mode: 'Mode',
  modeNormal: 'Normal',
  modeCompact: 'Compact',
  modeTaskbar: 'Taskbar',
  clickThroughHint: 'Clicks go through the widget. Turn it off to drag it.',
  alertAt: 'Usage alert',
  alertHint: 'The bars turn red above this value.',
  notify: 'Notify when usage passes the alert',
  notifyHint: 'A Windows notification when the session or the week passes the alert.',
  showBuddies: 'Show buddies',
  maxBuddies: 'Maximum buddies',
  maxBuddiesHint: 'One per open Claude Code session.',
  maxBuddiesWarning:
    'More than 3 buddies use more CPU and memory to draw and make the widget wider. On slower computers, keep 3 or fewer.',
  forceMotionHint: "Walks and hops even with Windows' animation effects turned off.",
  musicHint: 'Headphones and dancing while Spotify is playing.',
  meetingHint: '"On air" light, headset and webcam while Teams is in a meeting.',
  integrationHint: "The buddies react to Claude Code through a hook in each account's settings.json.",
  integrationAll: 'On in every account',
  integrationSome: 'On in some accounts only',
  integrationNone: 'Off',
  version: (v) => `Version ${v}`,
  updatesHint: 'Checks GitHub every 6 hours and installs when the app quits.',
  alertTitle: 'Claude usage',
  alertSession: (pct) => `The current session passed ${pct}%.`,
  alertWeek: (pct) => `This week's usage passed ${pct}%.`
}

const STRINGS: Record<Lang, Strings> = { pt, en }

/** Os textos de um idioma. */
export const strings = (lang: Lang): Strings => STRINGS[lang]
