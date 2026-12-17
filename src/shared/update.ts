/**
 * Regras das versões novas (veja `main/updater.ts`): o estado do que o updater está fazendo, os itens da bandeja em cada
 * estado e a resposta do "Procurar versão nova agora". Puro, sem Electron.
 */

/** Onde ficam os releases. O updater só fala com o GitHub. */
export const REPO = { owner: 'Jplmedinilha', repo: 'claude-buddy' } as const

/** Página de um release, para o modo manual abrir no navegador. */
export const releaseUrl = (version: string): string =>
  `https://github.com/${REPO.owner}/${REPO.repo}/releases/tag/v${version}`

/**
 * Como esta cópia recebe versões novas, decidido uma vez ao abrir:
 * - `auto`: instalada na pasta do usuário: baixa sozinha e instala ao reiniciar.
 * - `portable`: o portátil: só avisa e abre a página do release (o instalador criaria uma segunda cópia).
 * - `protected`: instalada numa pasta sem permissão de escrita (ex.: Program Files): só avisa (atualizar pediria
 *   administrador).
 */
export type UpdateMode = 'auto' | 'portable' | 'protected'

export const isManual = (mode: UpdateMode): boolean => mode !== 'auto'

export type UpdateStatus = 'idle' | 'checking' | 'available' | 'downloading' | 'ready' | 'error'

export interface UpdateState {
  status: UpdateStatus
  /** A versão nova, a partir de `available`. */
  version: string | null
  /** O motivo da última falha (só em `error`). */
  error: string | null
}

export const INITIAL_UPDATE: UpdateState = { status: 'idle', version: null, error: null }

/** O que o `autoUpdater` avisa, já sem os detalhes que não importam aqui. */
export type UpdateEvent =
  | { type: 'checking' }
  | { type: 'available'; version: string }
  | { type: 'none' }
  | { type: 'progress' }
  | { type: 'downloaded'; version: string }
  | { type: 'error'; message: string }

/**
 * O estado depois de um aviso do updater. Uma versão já encontrada (no modo manual) ou já baixada não se perde numa
 * consulta nova nem numa falha de rede: o item da bandeja continua lá.
 */
export function nextUpdate(state: UpdateState, event: UpdateEvent, mode: UpdateMode): UpdateState {
  const kept = state.status === 'ready' || (state.status === 'available' && isManual(mode))
  switch (event.type) {
    case 'checking':
      return kept || state.status === 'downloading' ? state : { status: 'checking', version: null, error: null }
    case 'available':
      if (state.status === 'ready' && state.version === event.version) return state
      return { status: isManual(mode) ? 'available' : 'downloading', version: event.version, error: null }
    case 'progress':
      return state.status === 'ready' ? state : { ...state, status: 'downloading', error: null }
    case 'downloaded':
      return { status: 'ready', version: event.version, error: null }
    case 'none':
      return kept ? state : INITIAL_UPDATE
    case 'error':
      return kept ? state : { status: 'error', version: state.version, error: event.message }
  }
}

/** Um item do grupo de versões na bandeja. `tray.ts` liga cada `id` à ação dele. */
export type UpdateItem =
  | { id: 'current'; label: string }
  | { id: 'enabled'; label: string; checked: boolean }
  | { id: 'check'; label: string; enabled: boolean }
  | { id: 'install'; label: string }
  | { id: 'download'; label: string }

/**
 * Os itens da bandeja. Falam de "versão", nunca de "atualizar": "Atualizar agora" já é a consulta do uso do plano.
 * Fora do app empacotado (`npm run dev`), só a versão atual.
 */
export function updateItems(o: {
  current: string
  packaged: boolean
  mode: UpdateMode
  enabled: boolean
  state: UpdateState
}): UpdateItem[] {
  const items: UpdateItem[] = [{ id: 'current', label: `Claude Buddy ${o.current}` }]
  if (!o.packaged) return items
  const { status, version } = o.state
  items.push({ id: 'enabled', label: 'Procurar novas versões', checked: o.enabled })
  if (status === 'checking') items.push({ id: 'check', label: 'Procurando versão nova…', enabled: false })
  else if (status === 'downloading' && version) items.push({ id: 'check', label: `Baixando a versão ${version}…`, enabled: false })
  else items.push({ id: 'check', label: 'Procurar versão nova agora', enabled: true })
  if (status === 'ready' && version && !isManual(o.mode)) items.push({ id: 'install', label: `Reiniciar e instalar a versão ${version}` })
  if (status === 'available' && version && isManual(o.mode)) items.push({ id: 'download', label: `Baixar a versão ${version}` })
  return items
}

/** O que uma consulta pedida pelo usuário encontrou. */
export type CheckOutcome = { kind: 'latest' } | { kind: 'found'; version: string } | { kind: 'error'; message: string }

/** A caixa de diálogo do "Procurar versão nova agora". Só essa consulta mostra erro: as automáticas ficam quietas. */
export function checkMessage(outcome: CheckOutcome, current: string, mode: UpdateMode, state: UpdateState): { message: string; detail?: string } {
  if (outcome.kind === 'error') return { message: 'Não deu para procurar versão nova.', detail: outcome.message }
  if (outcome.kind === 'latest') return { message: `Você já está na versão mais nova (${current}).` }
  const v = outcome.version
  if (isManual(mode)) return { message: `A versão ${v} está disponível.`, detail: `Use "Baixar a versão ${v}" no menu da bandeja.` }
  if (state.status === 'ready' && state.version === v) {
    return { message: `A versão ${v} já foi baixada.`, detail: `Use "Reiniciar e instalar a versão ${v}" no menu da bandeja, ou feche o app.` }
  }
  return {
    message: `Baixando a versão ${v}…`,
    detail: `Quando terminar, o menu da bandeja mostra "Reiniciar e instalar a versão ${v}". Se você não clicar, ela instala quando o app fechar.`
  }
}

/** O aviso antes de abrir a página do release, numa cópia que não consegue se atualizar sozinha por causa da pasta. */
export const PROTECTED_NOTICE =
  'Esta cópia está numa pasta que pede administrador para atualizar. Desinstale-a e instale a versão nova, que fica na sua ' +
  'pasta de usuário e se atualiza sozinha.'
