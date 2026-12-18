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
    limited: { title: 'Muitas consultas', text: 'O Claude pediu uma pausa. Tentando de novo em alguns minutos.', note: 'Desatualizado' },
    error: { title: 'Sem conexão com o Claude', text: 'Tentando de novo em instantes.', note: 'Desatualizado' }
  },
  updatedAt: (note: string, when: string): string => `${note} · atualizado ${when}`,
  withAccount: (text: string, account: string): string => `${text} · conta ${account}`,
  withFailure: (text: string, failure: string): string => `${text} (motivo: ${failure})`,
  inMeeting: 'Em reunião no Teams',
  cameraOn: 'câmera ligada',

  settings: 'Configurações…',
  settingsTitle: 'Configurações do Claude Buddy',
  searchLabel: 'Pesquisar nas configurações',
  searchPlaceholder: 'Pesquisar configurações (Ctrl+F)',
  searchEmpty: (q: string): string => `Nenhuma configuração com "${q}".`,
  secSecurity: 'Segurança',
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
  taskbarDisplay: 'Monitor da faixa',
  taskbarDisplayHint: 'Em qual barra de tarefas a faixa fica.',
  displayName: (n: number, label: string, width: number, height: number, primary: boolean): string =>
    `${n}. ${label || 'Monitor'} · ${width}×${height}${primary ? ' (principal)' : ''}`,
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
  guard: 'Filtro de dados pessoais',
  guardHint:
    'Antes de o prompt ir para o Claude, um hook confere o texto digitado. Achou dado pessoal ou segredo: o prompt não ' +
    'sai do computador e o boneco tritura o papel.',
  guardMissing: (accounts: string): string =>
    `O filtro não está nestas contas: ${accounts}. Confira se o settings.json delas é um JSON válido.`,
  guardNoKinds: 'Nenhum tipo de dado marcado: o filtro está ligado, mas não confere o texto dos prompts.',
  guardKinds: {
    cpf: 'CPF',
    cnpj: 'CNPJ',
    card: 'Cartão de crédito',
    email: 'E-mail',
    phone: 'Telefone',
    secret: 'Chaves de API e tokens'
  },
  guardKindHints: {
    cpf: 'Só CPF válido, com os dígitos verificadores certos, formatado ou só com números.',
    cnpj: 'Numérico ou alfanumérico, com os dígitos verificadores certos. O alfanumérico só formatado.',
    card: 'Só número que passa na conta do cartão e é de uma bandeira conhecida.',
    email: 'Endereços de exemplo (example.com, .test) não contam. Desligue se barrar demais em código.',
    phone: 'Telefone brasileiro formatado, como (11) 98765-4321. Desligue se barrar demais em código.',
    secret: 'Chaves privadas, tokens do GitHub, GitLab, Slack e npm, chaves da AWS, Anthropic, OpenAI, Google, Stripe e Azure, e JWT.'
  },
  guardFiles: 'Arquivos sensíveis',
  guardFilesHint:
    'Não deixa o Claude ler .env, chaves privadas e arquivos de credenciais (pelas ferramentas Read e Grep). Cada leitura ' +
    'espera o filtro: em máquina lenta, pode atrasar um pouco.',
  guardFileBlocks: 'Arquivo sensível',
  guardRetry: 'Tentar de novo',
  guardAccountOk: 'Protegida',
  guardAccountMissing: 'Sem o filtro',
  guardTest: 'Testar um texto',
  guardTestHint: 'Cole um trecho para ver se o filtro o barraria. O texto não é guardado nem enviado.',
  guardTestPlaceholder: 'Cole aqui um prompt de exemplo',
  guardTestPass: 'Passaria: nenhum dado pessoal ou segredo achado.',
  guardTestBlock: (kinds: string): string => `Seria barrado: ${kinds}.`,
  guardTestUnticked: (kinds: string): string => `Achou também ${kinds}, mas está desmarcado.`,
  guardTestOnlyUnticked: (kinds: string): string => `Passaria: achou ${kinds}, mas está desmarcado.`,
  guardTestFilterOff: (kinds: string): string => `Achou ${kinds}, mas o filtro está desligado: passaria.`,
  guardTestError: 'Não deu para testar agora.',
  guardBlocks: 'Prompts barrados nos últimos 7 dias',
  guardBlocksHint: 'Guarda só a hora e o tipo de dado, nunca o texto.',
  guardBlocksDetail: (detail: string): string => `${detail}. Guarda só a hora e o tipo de dado, nunca o texto.`,
  guardFailedTitle: 'Não deu para alterar o filtro de dados pessoais em todas as contas',
  version: (v: string): string => `Versão ${v}`,
  updatesHint: 'Procura no GitHub a cada 6 horas e instala quando o app fecha.',
  alertTitle: 'Uso do Claude',
  alertSession: (pct: number): string => `A sessão atual passou de ${pct}%.`,
  alertWeek: (pct: number): string => `O uso da semana passou de ${pct}%.`,

  // ---------- expediente ----------
  secWorkday: 'Expediente',
  workdayShow: 'Mostrar o expediente',
  workdayHint: 'Uma barra verde embaixo do uso, da entrada até a saída.',
  workStart: 'Entrada',
  workEnd: 'Saída',
  workDays: 'Dias',
  /** Domingo a sábado (índice de `getDay()`). */
  dayLetters: ['D', 'S', 'T', 'Q', 'Q', 'S', 'S'] as readonly string[],
  dayNames: ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'] as readonly string[],
  lunch: 'Almoço',
  lunchStart: 'Início',
  lunchEnd: 'Fim',
  fireworks: 'Fogos de artifício',
  celebrate: 'Bonecos comemoram',
  previewShow: 'Ver o show',
  previewShowStrip: 'Na barra de tarefas não há fogos: o show é só a comemoração.',
  overtime: 'Hora extra',
  overtimeHint: 'Bonecos cansados fora do horário e no fim de semana.',
  workdayErrors: {
    type: 'Horário inválido.',
    order: 'A saída precisa ser depois da entrada.',
    days: 'Escolha pelo menos um dia.',
    lunch: 'O almoço precisa ficar dentro do expediente.'
  },
  /** "11:55, 12:00 e 17:00". */
  timeList: (times: readonly string[]): string =>
    times.length < 2 ? times.join('') : `${times.slice(0, -1).join(', ')} e ${times.at(-1)}`,
  workLeft: (left: string, end: string): string => `faltam ${left} · ${end}`,
  lunchIn: (min: number): string => `almoço em ${min} min`,
  lunchUntil: (time: string): string => `almoço até ${time}`,
  timeToGo: 'hora de ir embora!',
  overtimeFor: (time: string): string => `hora extra · ${time}`,
  weekendOvertime: (time: string): string => `fim de semana · hora extra ${time}`,

  // ---------- vida dos bonecos ----------
  games: 'Videogame de manhã, cerveja a partir das',
  gamesTime: 'Horário da cerveja',
  fridayHat: 'Chapéu de festa na sexta-feira',
  sweat: 'Suar com o uso no limite',
  resetParty: 'Comemorar quando a sessão de 5 h reseta',
  nap: 'Cochilar quando ficam parados',
  napHint: 'Na cadeira, depois de 10 min sem nada do Claude Code.',
  stretch: 'Alongar depois de 1 h de trabalho',
  poke: 'Reagir ao clique e ao arremesso',
  pokeHint: 'Clique ou jogue um boneco pela tela: ele volta sozinho. Precisa do click-through desligado.',

  // ---------- novidades ----------
  news: (v: string): string => `Novidades da ${v}`,
  allVersions: 'Todas as versões',
  newsInstalled: (v: string): string => `Claude Buddy ${v} instalado: veja as novidades`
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
    limited: { title: 'Too many requests', text: 'Claude asked for a pause. Retrying in a few minutes.', note: 'Out of date' },
    error: { title: 'No connection to Claude', text: 'Retrying shortly.', note: 'Out of date' }
  },
  updatedAt: (note, when) => `${note} · updated ${when}`,
  withAccount: (text, account) => `${text} · account ${account}`,
  withFailure: (text, failure) => `${text} (reason: ${failure})`,
  inMeeting: 'In a Teams meeting',
  cameraOn: 'camera on',

  settings: 'Settings…',
  settingsTitle: 'Claude Buddy settings',
  searchLabel: 'Search settings',
  searchPlaceholder: 'Search settings (Ctrl+F)',
  searchEmpty: (q) => `No settings match "${q}".`,
  secSecurity: 'Security',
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
  taskbarDisplay: 'Strip monitor',
  taskbarDisplayHint: 'Which taskbar the strip sits on.',
  displayName: (n, label, width, height, primary) => `${n}. ${label || 'Monitor'} · ${width}×${height}${primary ? ' (main)' : ''}`,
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
  guard: 'Personal data filter',
  guardHint:
    'Before a prompt goes to Claude, a hook checks the text you typed. If it finds personal data or a secret, the prompt ' +
    'never leaves this computer and the buddy shreds the paper.',
  guardMissing: (accounts) =>
    `The filter is not in these accounts: ${accounts}. Check that their settings.json is valid JSON.`,
  guardNoKinds: 'No kind of data is ticked: the filter is on, but it does not check the text of your prompts.',
  guardKinds: {
    cpf: 'CPF',
    cnpj: 'CNPJ',
    card: 'Credit card',
    email: 'Email',
    phone: 'Phone number',
    secret: 'API keys and tokens'
  },
  guardKindHints: {
    cpf: 'Only a valid CPF, with the right check digits, formatted or digits only.',
    cnpj: 'Numeric or alphanumeric, with the right check digits. The alphanumeric one only when formatted.',
    card: 'Only a number that passes the card checksum and belongs to a known card brand.',
    email: "Example addresses (example.com, .test) don't count. Turn it off if it blocks too much in code.",
    phone: 'A formatted Brazilian phone number, like (11) 98765-4321. Turn it off if it blocks too much in code.',
    secret: 'Private keys, GitHub, GitLab, Slack and npm tokens, AWS, Anthropic, OpenAI, Google, Stripe and Azure keys, and JWTs.'
  },
  guardFiles: 'Sensitive files',
  guardFilesHint:
    "Keeps Claude from reading .env files, private keys and credential files (through the Read and Grep tools). Each read " +
    'waits for the filter: on a slow computer, it can add a small delay.',
  guardFileBlocks: 'Sensitive file',
  guardRetry: 'Try again',
  guardAccountOk: 'Protected',
  guardAccountMissing: 'No filter',
  guardTest: 'Test some text',
  guardTestHint: 'Paste a snippet to see whether the filter would block it. The text is not saved or sent.',
  guardTestPlaceholder: 'Paste a sample prompt here',
  guardTestPass: 'Would go through: no personal data or secrets found.',
  guardTestBlock: (kinds) => `Would be blocked: ${kinds}.`,
  guardTestUnticked: (kinds) => `Also found ${kinds}, but it is unticked.`,
  guardTestOnlyUnticked: (kinds) => `Would go through: found ${kinds}, but it is unticked.`,
  guardTestFilterOff: (kinds) => `Found ${kinds}, but the filter is off: it would go through.`,
  guardTestError: 'Could not test right now.',
  guardBlocks: 'Prompts blocked in the last 7 days',
  guardBlocksHint: 'Keeps only the time and the kind of data, never the text.',
  guardBlocksDetail: (detail) => `${detail}. Keeps only the time and the kind of data, never the text.`,
  guardFailedTitle: 'Could not change the personal data filter in every account',
  version: (v) => `Version ${v}`,
  updatesHint: 'Checks GitHub every 6 hours and installs when the app quits.',
  alertTitle: 'Claude usage',
  alertSession: (pct) => `The current session passed ${pct}%.`,
  alertWeek: (pct) => `This week's usage passed ${pct}%.`,

  secWorkday: 'Workday',
  workdayShow: 'Show the workday',
  workdayHint: 'A green bar under the usage, from start to end of the day.',
  workStart: 'Start',
  workEnd: 'End',
  workDays: 'Days',
  dayLetters: ['S', 'M', 'T', 'W', 'T', 'F', 'S'],
  dayNames: ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'],
  lunch: 'Lunch',
  lunchStart: 'From',
  lunchEnd: 'To',
  fireworks: 'Fireworks',
  celebrate: 'Buddies celebrate',
  previewShow: 'Preview the show',
  previewShowStrip: 'There are no fireworks on the taskbar: the show is just the celebration.',
  overtime: 'Overtime',
  overtimeHint: 'Tired buddies outside working hours and on weekends.',
  workdayErrors: {
    type: 'Invalid time.',
    order: 'The end has to be after the start.',
    days: 'Pick at least one day.',
    lunch: 'Lunch has to be inside the workday.'
  },
  timeList: (times) => (times.length < 2 ? times.join('') : `${times.slice(0, -1).join(', ')} and ${times.at(-1)}`),
  workLeft: (left, end) => `${left} left · ${end}`,
  lunchIn: (min) => `lunch in ${min} min`,
  lunchUntil: (time) => `lunch until ${time}`,
  timeToGo: 'time to go home!',
  overtimeFor: (time) => `overtime · ${time}`,
  weekendOvertime: (time) => `weekend · overtime ${time}`,

  games: 'Video games in the morning, beer from',
  gamesTime: 'Beer time',
  fridayHat: 'Party hat on Fridays',
  sweat: 'Sweat when usage is near the limit',
  resetParty: 'Celebrate when the 5-hour session resets',
  nap: 'Nap when idle',
  napHint: 'In the chair, after 10 min with nothing from Claude Code.',
  stretch: 'Stretch after 1 h of work',
  poke: 'React to clicks and throws',
  pokeHint: 'Click a buddy or throw it across the screen: it walks back. Needs click-through off.',

  news: (v) => `What's new in ${v}`,
  allVersions: 'All versions',
  newsInstalled: (v) => `Claude Buddy ${v} installed: see what's new`
}

const STRINGS: Record<Lang, Strings> = { pt, en }

/** Os textos de um idioma. */
export const strings = (lang: Lang): Strings => STRINGS[lang]
