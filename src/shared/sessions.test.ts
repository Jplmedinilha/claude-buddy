import { describe, expect, it } from 'vitest'
import { IDLE_AFTER_MS, parseHookEvent, SessionTracker, toolToState } from './sessions'
import type { HookEvent } from './types'

const ev = (hook_event_name: HookEvent['hook_event_name'], session_id = 'a', tool_name?: string): HookEvent => ({
  hook_event_name,
  session_id,
  tool_name
})

describe('toolToState', () => {
  it.each([
    ['Edit', 'hammering'],
    ['Write', 'hammering'],
    ['MultiEdit', 'hammering'],
    ['NotebookEdit', 'hammering'],
    ['Read', 'reading'],
    ['Grep', 'reading'],
    ['Glob', 'reading'],
    ['LS', 'reading'],
    ['Bash', 'typing'],
    ['PowerShell', 'typing'],
    ['WebSearch', 'searching'],
    ['WebFetch', 'searching'],
    ['Task', 'delegating'],
    ['Agent', 'delegating'],
    ['mcp__github__create_issue', 'carrying'],
    ['QualquerOutra', 'carrying']
  ])('%s → %s', (tool, state) => {
    expect(toolToState(tool)).toBe(state)
  })
})

describe('parseHookEvent', () => {
  it('aceita o payload do hook e guarda só os campos usados', () => {
    expect(
      parseHookEvent({ hook_event_name: 'PreToolUse', session_id: 's1', tool_name: 'Edit', tool_input: { file: 'x' } })
    ).toEqual({ hook_event_name: 'PreToolUse', session_id: 's1', tool_name: 'Edit' })
    expect(parseHookEvent({ hook_event_name: 'Stop', session_id: 's1' })).toEqual({
      hook_event_name: 'Stop',
      session_id: 's1',
      tool_name: undefined
    })
  })
  it.each([
    ['não é objeto', 'oi'],
    ['nulo', null],
    ['evento desconhecido', { hook_event_name: 'Outro', session_id: 's' }],
    ['sem sessão', { hook_event_name: 'Stop' }],
    ['sessão vazia', { hook_event_name: 'Stop', session_id: '' }],
    ['sessão gigante', { hook_event_name: 'Stop', session_id: 'x'.repeat(300) }],
    ['ferramenta que não é texto', { hook_event_name: 'PreToolUse', session_id: 's', tool_name: 3 }],
    ['PreToolUse sem ferramenta', { hook_event_name: 'PreToolUse', session_id: 's' }]
  ])('recusa %s', (_why, json) => {
    expect(parseHookEvent(json)).toBeNull()
  })
})

describe('SessionTracker', () => {
  it('começa em idle', () => {
    expect(new SessionTracker().current(0)).toBe('idle')
  })

  it('pensa depois do prompt, até a primeira ferramenta', () => {
    const t = new SessionTracker()
    t.apply(ev('UserPromptSubmit'), 0)
    expect(t.current(0)).toBe('thinking')
    t.apply(ev('PreToolUse', 'a', 'Read'), 1)
    expect(t.current(1)).toBe('reading')
  })

  it('PostToolUse mantém a última ferramenta (sem piscar entre uma e outra)', () => {
    const t = new SessionTracker()
    t.apply(ev('PreToolUse', 'a', 'Edit'), 0)
    t.apply(ev('PostToolUse', 'a', 'Edit'), 1)
    expect(t.current(1)).toBe('hammering')
  })

  it('PostToolUse sem evento anterior não inventa estado', () => {
    const t = new SessionTracker()
    t.apply(ev('PostToolUse', 'a', 'Edit'), 0)
    expect(t.current(0)).toBe('idle')
  })

  it.each([
    ['Notification', 'waving'],
    ['StopFailure', 'dizzy'],
    ['Stop', 'idle'],
    ['SessionEnd', 'idle']
  ] as const)('%s → %s', (name, state) => {
    const t = new SessionTracker()
    t.apply(ev('PreToolUse', 'a', 'Bash'), 0)
    t.apply(ev(name), 1)
    expect(t.current(1)).toBe(state)
  })

  it('sem eventos por 3 min, volta para idle', () => {
    const t = new SessionTracker()
    t.apply(ev('PreToolUse', 'a', 'Bash'), 0)
    expect(t.current(IDLE_AFTER_MS - 1)).toBe('typing')
    expect(t.current(IDLE_AFTER_MS)).toBe('idle')
  })

  it('a sessão ativa mais recente vence', () => {
    const t = new SessionTracker()
    t.apply(ev('PreToolUse', 'a', 'Bash'), 0)
    t.apply(ev('PreToolUse', 'b', 'Read'), 1)
    expect(t.current(1)).toBe('reading')
    t.apply(ev('PreToolUse', 'a', 'Edit'), 2)
    expect(t.current(2)).toBe('hammering')
  })

  it('uma sessão que terminou não esconde outra que ainda trabalha', () => {
    const t = new SessionTracker()
    t.apply(ev('PreToolUse', 'a', 'Bash'), 0)
    t.apply(ev('PreToolUse', 'b', 'Read'), 1)
    t.apply(ev('Stop', 'b'), 2)
    expect(t.current(2)).toBe('typing')
    t.apply(ev('SessionEnd', 'a'), 3)
    expect(t.current(3)).toBe('idle')
  })
})
