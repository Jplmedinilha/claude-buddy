import { DEFAULT_MAX_BUDDIES } from './prefs'
import { GUARD_EVENT, HOOK_EVENTS, type BuddyState, type CrewMember, type HookEvent } from './types'

/** Sessão sem eventos por este tempo conta como parada (o Claude Code não avisa quando o usuário interrompe). */
export const IDLE_AFTER_MS = 3 * 60 * 1000
/**
 * Quanto o boneco tritura o prompt barrado pelo filtro de dados pessoais. Depois disso descansa: o Claude Code não manda
 * nenhum evento depois de um prompt barrado.
 */
export const SHRED_MS = 8_000
/**
 * O `UserPromptSubmit` do `buddy-hook.js` roda junto com o filtro e pode chegar depois do bloqueio. Até este tempo depois
 * de um bloqueio, ele é o mesmo prompt barrado e não tira o boneco da fragmentadora.
 */
export const BLOCK_RACE_MS = 3_000
/** Sessão sem eventos por este tempo conta como fechada (terminal fechado sem `SessionEnd`): o boneco vai embora. */
export const GONE_AFTER_MS = 30 * 60 * 1000

const MAX_ID = 200
/** Caminhos do Windows passam fácil de 200 caracteres; o corpo inteiro continua limitado a 4 KB no servidor. */
const MAX_DIR = 1024

const TOOL_STATES: Record<string, BuddyState> = {
  Edit: 'hammering',
  Write: 'hammering',
  MultiEdit: 'hammering',
  NotebookEdit: 'hammering',
  Read: 'reading',
  Grep: 'reading',
  Glob: 'reading',
  LS: 'reading',
  Bash: 'typing',
  PowerShell: 'typing',
  WebSearch: 'searching',
  WebFetch: 'searching',
  Task: 'delegating',
  Agent: 'delegating'
}

/** Ferramenta → animação. MCP e qualquer outra: carregando uma caixa. */
export const toolToState = (tool: string): BuddyState => (Object.hasOwn(TOOL_STATES, tool) ? TOOL_STATES[tool] : 'carrying')

const isId = (v: unknown): v is string => typeof v === 'string' && v.length > 0 && v.length <= MAX_ID

/** Valida o corpo recebido em `/event`. Devolve só os campos usados, ou `null` se não servir. */
export function parseHookEvent(json: unknown): HookEvent | null {
  if (typeof json !== 'object' || json === null) return null
  const { hook_event_name, session_id, tool_name, config_dir } = json as Record<string, unknown>
  const known = HOOK_EVENTS.includes(hook_event_name as (typeof HOOK_EVENTS)[number]) || hook_event_name === GUARD_EVENT
  if (!known || !isId(session_id)) return null
  if (tool_name !== undefined && !isId(tool_name)) return null
  if (hook_event_name === 'PreToolUse' && tool_name === undefined) return null
  const dirOk = typeof config_dir === 'string' && config_dir.length > 0 && config_dir.length <= MAX_DIR
  if (config_dir !== undefined && !dirOk) return null
  return { hook_event_name: hook_event_name as HookEvent['hook_event_name'], session_id, tool_name, config_dir: config_dir as string | undefined }
}

interface Session {
  state: BuddyState
  at: number
  /** `null` = sessão sem boneco na tela (já há outras 3 mais recentes). */
  slot: number | null
}

/** Compara duas listas de bonequinhos (o main só manda quando muda). */
export const sameCrew = (a: readonly CrewMember[], b: readonly CrewMember[]): boolean =>
  a.length === b.length && a.every((m, i) => m.slot === b[i].slot && m.state === b[i].state)

/**
 * Estado por sessão do Claude Code: cada sessão ganha um bonequinho (até o máximo, `setMax`) e fica com o mesmo slot,
 * e portanto a mesma cor, até fechar. Com mais sessões que bonecos, a que mandou evento há mais tempo cede o lugar.
 */
export class SessionTracker {
  private readonly sessions = new Map<string, Session>()
  /** Slot do último boneco que sobrou. Sem sessões, é ele que fica na cadeira, para não trocar de cor. */
  private lastSlot = 0
  private max = DEFAULT_MAX_BUDDIES

  /**
   * Mudou o máximo de bonecos. As sessões com evento mais recente ficam com os lugares: quem já tinha boneco num lugar que
   * continua existindo não troca de cor, e quem sobrou espera um lugar vagar.
   */
  setMax(max: number): void {
    this.max = max
    const top = new Set([...this.sessions.values()].sort((a, b) => b.at - a.at).slice(0, max))
    for (const s of this.sessions.values()) if (s.slot !== null && (!top.has(s) || s.slot >= max)) s.slot = null
    if (this.lastSlot >= max) this.lastSlot = 0
    for (const s of top) s.slot ??= this.freeSlot()
  }

  /** Esquece todas as sessões (trocou de conta): fica um boneco só, parado, com a cor de sempre. */
  reset(): void {
    this.sessions.clear()
    this.lastSlot = 0
  }

  apply(e: HookEvent, now: number): void {
    const prev = this.sessions.get(e.session_id)
    if (e.hook_event_name === 'UserPromptSubmit' && prev?.state === 'shredding' && now - prev.at < BLOCK_RACE_MS) return
    const state = this.next(e, prev)
    if (state === null) return
    if (e.hook_event_name === 'SessionEnd') return this.remove(e.session_id)
    const s = prev ?? { state, at: now, slot: null }
    s.state = state
    s.at = now
    this.sessions.set(e.session_id, s)
    s.slot ??= this.freeSlot() ?? this.bump()
  }

  /** Os bonequinhos agora: sessões paradas há 3 min ficam em idle; há 30 min, vão embora. A fragmentadora dura 8 s. */
  crew(now: number): CrewMember[] {
    for (const [id, s] of this.sessions) if (now - s.at >= GONE_AFTER_MS) this.remove(id)
    const crew: CrewMember[] = []
    for (const s of this.sessions.values()) {
      if (s.slot === null) continue
      const rested = now - s.at >= IDLE_AFTER_MS || (s.state === 'shredding' && now - s.at >= SHRED_MS)
      crew.push({ slot: s.slot, state: rested ? 'idle' : s.state })
    }
    crew.sort((a, b) => a.slot - b.slot)
    return crew.length > 0 ? crew : [{ slot: this.lastSlot, state: 'idle' }]
  }

  private slotted(): Session[] {
    return [...this.sessions.values()].filter((s) => s.slot !== null)
  }

  /** O menor slot livre. A primeira sessão depois de um tempo sem nenhuma fica com o boneco que já está na tela. */
  private freeSlot(): number | null {
    const used = new Set(this.slotted().map((s) => s.slot))
    if (used.size === 0) return this.lastSlot
    for (let slot = 0; slot < this.max; slot++) if (!used.has(slot)) return slot
    return null
  }

  /** Tira o boneco da sessão com o evento mais antigo e devolve o slot dele. */
  private bump(): number {
    const oldest = this.slotted().reduce((a, b) => (b.at < a.at ? b : a))
    const slot = oldest.slot!
    oldest.slot = null
    return slot
  }

  private remove(id: string): void {
    const s = this.sessions.get(id)
    if (!s) return
    this.sessions.delete(id)
    if (s.slot === null) return
    // O lugar vago fica com a sessão sem boneco mais recente, se houver.
    let next: Session | null = null
    for (const o of this.sessions.values()) if (o.slot === null && (!next || o.at > next.at)) next = o
    if (next) next.slot = s.slot
    if (this.slotted().length === 0) this.lastSlot = s.slot
  }

  private next(e: HookEvent, prev: Session | undefined): BuddyState | null {
    switch (e.hook_event_name) {
      case 'SessionStart':
        // Também chega depois de /compact e ao retomar uma sessão: aí ela continua no que estava.
        return prev ? prev.state : 'idle'
      case 'UserPromptSubmit':
        return 'thinking'
      case 'PreToolUse':
        return toolToState(e.tool_name!)
      case 'PostToolUse':
        // Entre uma ferramenta e outra, continua na última animação.
        return prev ? prev.state : null
      case 'Notification':
        return 'waving'
      case 'StopFailure':
        return 'dizzy'
      case GUARD_EVENT:
        return 'shredding'
      case 'Stop':
      case 'SessionEnd':
        return 'idle'
    }
  }
}
