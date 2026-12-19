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
/**
 * Com uma pergunta esperando resposta, a placa fica de pé sem limite de 3 min: quem foi almoçar ainda vê o aviso na
 * volta. O teto só existe para o terminal fechado sem `SessionEnd` não deixar um boneco acenando para sempre.
 */
export const ASKING_GONE_AFTER_MS = 12 * 60 * 60 * 1000

/**
 * Os hooks rodam em paralelo (`async`), e com antivírus corporativo só abrir o `node` leva de 1 s a mais de 10 s: os
 * eventos chegam fora de ordem. O aviso de permissão (que o Claude Code manda 6 s depois do pedido) pode chegar depois do
 * `PostToolUse` e do `Stop`, com a pergunta já respondida. O Claude Code encerra o hook no `timeout` (5 s, com alguma
 * folga), então nada chega mais atrasado que isto: pergunta que chega até este tempo depois de tudo resolvido é velha.
 */
export const LATE_EVENT_MS = 15_000

/** Ferramentas que param o Claude Code esperando uma resposta do usuário. */
const QUESTION_TOOLS: ReadonlySet<string> = new Set(['AskUserQuestion', 'ExitPlanMode'])
/**
 * `Notification` que espera o usuário decidir algo sobre uma ferramenta em andamento: permissão ou formulário de um
 * servidor MCP. Chegando depois de as ferramentas terminarem, é atrasado.
 */
const TOOL_WAITS: ReadonlySet<string> = new Set(['permission_prompt', 'elicitation_dialog', 'elicitation_url_dialog'])
/**
 * `Notification` que espera o usuário: as de ferramenta e um agente pedindo resposta. O `idle_prompt` (terminou, 60 s sem
 * digitar) não é pergunta: acena um pouco e descansa, como antes. Os outros tipos (login feito, agente terminou…) não
 * mexem no boneco.
 */
const ASKING_NOTIFICATIONS: ReadonlySet<string> = new Set([...TOOL_WAITS, 'agent_needs_input'])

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
  const { hook_event_name, session_id, tool_name, notification_type, config_dir } = json as Record<string, unknown>
  const known = HOOK_EVENTS.includes(hook_event_name as (typeof HOOK_EVENTS)[number]) || hook_event_name === GUARD_EVENT
  if (!known || !isId(session_id)) return null
  if (tool_name !== undefined && !isId(tool_name)) return null
  if (hook_event_name === 'PreToolUse' && tool_name === undefined) return null
  if (notification_type !== undefined && !isId(notification_type)) return null
  const dirOk = typeof config_dir === 'string' && config_dir.length > 0 && config_dir.length <= MAX_DIR
  if (config_dir !== undefined && !dirOk) return null
  const e: HookEvent = {
    hook_event_name: hook_event_name as HookEvent['hook_event_name'],
    session_id,
    tool_name,
    config_dir: config_dir as string | undefined
  }
  if (notification_type !== undefined) e.notification_type = notification_type
  return e
}

interface Session {
  state: BuddyState
  at: number
  /** Esperando o usuário responder: a placa não sai com o tempo, só com o próximo evento da sessão. */
  asking: boolean
  /** Ferramentas começadas (`PreToolUse`) e ainda sem `PostToolUse`. Nunca negativo: evento perdido não quebra a conta. */
  openTools: number
  /** Quando a última ferramenta aberta terminou (ou o turno acabou). `null` = há ferramenta em andamento. */
  settledAt: number | null
  /** Quando chegou o `Stop`. `null` = turno em andamento (houve prompt ou ferramenta depois). */
  stoppedAt: number | null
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
    if (prev && this.late(e, prev, now)) return
    const step = this.next(e, prev)
    if (step === null) return
    if (e.hook_event_name === 'SessionEnd') return this.remove(e.session_id)
    const s = prev ?? { ...step, at: now, slot: null, openTools: 0, settledAt: null, stoppedAt: null }
    s.state = step.state
    s.asking = step.asking
    s.at = now
    this.track(e, s, now)
    this.sessions.set(e.session_id, s)
    s.slot ??= this.freeSlot() ?? this.bump()
  }

  /**
   * Os bonequinhos agora: sessões paradas há 3 min ficam em idle; há 30 min, vão embora. A fragmentadora dura 8 s. Com
   * uma pergunta esperando, a placa fica até a resposta (ou até `ASKING_GONE_AFTER_MS`).
   */
  crew(now: number): CrewMember[] {
    for (const [id, s] of this.sessions) if (now - s.at >= (s.asking ? ASKING_GONE_AFTER_MS : GONE_AFTER_MS)) this.remove(id)
    const crew: CrewMember[] = []
    for (const s of this.sessions.values()) {
      if (s.slot === null) continue
      const rested = !s.asking && (now - s.at >= IDLE_AFTER_MS || (s.state === 'shredding' && now - s.at >= SHRED_MS))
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

  /**
   * Tira o boneco da sessão com o evento mais antigo e devolve o slot dele. Quem espera uma resposta só cede o lugar se
   * todos estiverem esperando: a pergunta parada há mais tempo não pode sumir da tela por isso.
   */
  private bump(): number {
    const slotted = this.slotted()
    const free = slotted.filter((s) => !s.asking)
    const oldest = (free.length > 0 ? free : slotted).reduce((a, b) => (b.at < a.at ? b : a))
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

  /**
   * Uma pergunta que chegou atrasada, com tudo já resolvido (veja `LATE_EVENT_MS`). O aviso de permissão é de uma
   * ferramenta em andamento: sem nenhuma aberta, a resposta já veio. O `AskUserQuestion` só pode vir com o turno aberto.
   * Se o evento que abriria a ferramenta se perdeu, a pergunta passa depois da janela: no pior caso a placa não sobe.
   */
  private late(e: HookEvent, prev: Session, now: number): boolean {
    const recent = (t: number | null) => t !== null && now - t < LATE_EVENT_MS
    if (e.hook_event_name === 'Notification') return TOOL_WAITS.has(e.notification_type ?? '') && recent(prev.settledAt)
    if (e.hook_event_name === 'PreToolUse') return QUESTION_TOOLS.has(e.tool_name!) && recent(prev.stoppedAt)
    return false
  }

  /** Acompanha as ferramentas em andamento e o fim do turno, para reconhecer as perguntas atrasadas. */
  private track(e: HookEvent, s: Session, now: number): void {
    switch (e.hook_event_name) {
      case 'PreToolUse':
        s.openTools++
        s.settledAt = null
        s.stoppedAt = null
        break
      case 'PostToolUse':
        s.openTools = Math.max(0, s.openTools - 1)
        if (s.openTools === 0) s.settledAt = now
        break
      case 'Stop':
      case 'StopFailure':
        s.openTools = 0
        s.settledAt = now
        s.stoppedAt = now
        break
      case 'UserPromptSubmit':
        s.openTools = 0
        s.settledAt = null
        s.stoppedAt = null
        break
    }
  }

  /** O próximo estado da sessão, e se ele espera uma resposta. `null` = o evento não muda nada. */
  private next(e: HookEvent, prev: Session | undefined): { state: BuddyState; asking: boolean } | null {
    const to = (state: BuddyState, asking = false) => ({ state, asking })
    switch (e.hook_event_name) {
      case 'SessionStart':
        // Também chega depois de /compact e ao retomar uma sessão: aí ela continua no que estava.
        return prev ? to(prev.state, prev.asking) : to('idle')
      case 'UserPromptSubmit':
        return to('thinking')
      case 'PreToolUse':
        return QUESTION_TOOLS.has(e.tool_name!) ? to('waving', true) : to(toolToState(e.tool_name!))
      case 'PostToolUse':
        if (!prev) return null
        // Depois da resposta (ou da permissão dada e da ferramenta rodando), o Claude Code volta a pensar. Sem pergunta,
        // continua na última animação, sem piscar entre uma ferramenta e outra.
        return prev.asking ? to('thinking') : to(prev.state)
      case 'Notification':
        return this.notified(e.notification_type)
      case 'StopFailure':
        return to('dizzy')
      case GUARD_EVENT:
        return to('shredding')
      case 'Stop':
      case 'SessionEnd':
        return to('idle')
    }
  }

  private notified(type: string | undefined): { state: BuddyState; asking: boolean } | null {
    if (type !== undefined && ASKING_NOTIFICATIONS.has(type)) return { state: 'waving', asking: true }
    // O idle_prompt só chega 60 s depois de o Claude terminar de responder, nunca com uma pergunta aberta: se a placa
    // ainda está de pé, o evento que a baixaria se perdeu (hook encerrado no timeout). Acena e descansa, como sem tipo
    // (Claude Code antigo).
    if (type === undefined || type === 'idle_prompt') return { state: 'waving', asking: false }
    return null
  }
}
