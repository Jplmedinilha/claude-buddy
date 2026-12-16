import { HOOK_EVENTS, type BuddyState, type HookEvent } from './types'

/** Sessão sem eventos por este tempo conta como parada (o Claude Code não avisa quando o usuário interrompe). */
export const IDLE_AFTER_MS = 3 * 60 * 1000

const MAX_ID = 200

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
  const { hook_event_name, session_id, tool_name } = json as Record<string, unknown>
  if (!HOOK_EVENTS.includes(hook_event_name as HookEvent['hook_event_name']) || !isId(session_id)) return null
  if (tool_name !== undefined && !isId(tool_name)) return null
  if (hook_event_name === 'PreToolUse' && tool_name === undefined) return null
  return { hook_event_name: hook_event_name as HookEvent['hook_event_name'], session_id, tool_name }
}

interface Session {
  state: BuddyState
  at: number
}

/**
 * Estado por sessão do Claude Code. Mostra a sessão ativa (não idle) com o evento mais recente:
 * assim uma sessão que acabou de terminar não esconde outra que ainda está trabalhando.
 */
export class SessionTracker {
  private readonly sessions = new Map<string, Session>()

  apply(e: HookEvent, now: number): void {
    const prev = this.sessions.get(e.session_id)
    const state = this.next(e, prev)
    if (state === null) return
    if (e.hook_event_name === 'SessionEnd') this.sessions.delete(e.session_id)
    else this.sessions.set(e.session_id, { state, at: now })
  }

  current(now: number): BuddyState {
    let best: Session | null = null
    for (const [id, s] of this.sessions) {
      if (now - s.at >= IDLE_AFTER_MS) this.sessions.delete(id)
      else if (s.state !== 'idle' && (!best || s.at > best.at)) best = s
    }
    return best?.state ?? 'idle'
  }

  private next(e: HookEvent, prev: Session | undefined): BuddyState | null {
    switch (e.hook_event_name) {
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
      case 'Stop':
      case 'SessionEnd':
        return 'idle'
    }
  }
}
