import { describe, expect, it } from 'vitest'
import {
  ASKING_GONE_AFTER_MS,
  BLOCK_RACE_MS,
  GONE_AFTER_MS,
  IDLE_AFTER_MS,
  LATE_EVENT_MS,
  parseHookEvent,
  sameCrew,
  SessionTracker,
  SHRED_MS,
  toolToState
} from './sessions'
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
  it('do Notification, guarda só o tipo (nunca o texto do aviso)', () => {
    expect(
      parseHookEvent({ hook_event_name: 'Notification', session_id: 's1', notification_type: 'permission_prompt', message: 'x' })
    ).toEqual({ hook_event_name: 'Notification', session_id: 's1', tool_name: undefined, notification_type: 'permission_prompt' })
  })
  it('aceita a pasta da conta (config_dir), mesmo com mais de 200 caracteres', () => {
    const dir = 'C:/Users/ana/' + 'pasta-longa/'.repeat(30) + '.claude-my'
    expect(dir.length).toBeGreaterThan(200)
    expect(parseHookEvent({ hook_event_name: 'Stop', session_id: 's1', config_dir: dir })?.config_dir).toBe(dir)
  })
  it.each([
    ['config_dir vazio', { hook_event_name: 'Stop', session_id: 's', config_dir: '' }],
    ['config_dir que não é texto', { hook_event_name: 'Stop', session_id: 's', config_dir: 3 }],
    ['config_dir gigante', { hook_event_name: 'Stop', session_id: 's', config_dir: 'x'.repeat(1025) }],
    ['não é objeto', 'oi'],
    ['nulo', null],
    ['evento desconhecido', { hook_event_name: 'Outro', session_id: 's' }],
    ['sem sessão', { hook_event_name: 'Stop' }],
    ['sessão vazia', { hook_event_name: 'Stop', session_id: '' }],
    ['sessão gigante', { hook_event_name: 'Stop', session_id: 'x'.repeat(300) }],
    ['ferramenta que não é texto', { hook_event_name: 'PreToolUse', session_id: 's', tool_name: 3 }],
    ['PreToolUse sem ferramenta', { hook_event_name: 'PreToolUse', session_id: 's' }],
    ['tipo de aviso que não é texto', { hook_event_name: 'Notification', session_id: 's', notification_type: 1 }],
    ['tipo de aviso gigante', { hook_event_name: 'Notification', session_id: 's', notification_type: 'x'.repeat(300) }]
  ])('recusa %s', (_why, json) => {
    expect(parseHookEvent(json)).toBeNull()
  })
  it('aceita o aviso do filtro de dados pessoais (PromptBlocked), que não é evento do Claude Code', () => {
    expect(parseHookEvent({ hook_event_name: 'PromptBlocked', session_id: 's1', config_dir: 'C:/x/.claude' })).toEqual({
      hook_event_name: 'PromptBlocked',
      session_id: 's1',
      tool_name: undefined,
      config_dir: 'C:/x/.claude'
    })
  })
})

describe('SessionTracker: prompt barrado pelo filtro', () => {
  const states = (t: SessionTracker, now: number): Record<number, string> =>
    Object.fromEntries(t.crew(now).map((m) => [m.slot, m.state]))

  it('o boneco tritura por SHRED_MS e volta a descansar', () => {
    const t = new SessionTracker()
    t.apply(ev('PromptBlocked'), 1_000)
    expect(states(t, 1_000)).toEqual({ 0: 'shredding' })
    expect(states(t, 1_000 + SHRED_MS - 1)).toEqual({ 0: 'shredding' })
    expect(states(t, 1_000 + SHRED_MS)).toEqual({ 0: 'idle' })
  })

  it('o UserPromptSubmit do mesmo prompt, chegando depois do bloqueio, não tira o boneco da fragmentadora', () => {
    const t = new SessionTracker()
    t.apply(ev('PromptBlocked'), 1_000)
    t.apply(ev('UserPromptSubmit'), 1_000 + BLOCK_RACE_MS - 1)
    expect(states(t, 1_000 + BLOCK_RACE_MS)).toEqual({ 0: 'shredding' })
    expect(states(t, 1_000 + SHRED_MS)).toEqual({ 0: 'idle' })
  })

  it('chegando antes, o bloqueio vence; depois da janela, um prompt novo volta a pensar', () => {
    const t = new SessionTracker()
    t.apply(ev('UserPromptSubmit'), 1_000)
    t.apply(ev('PromptBlocked'), 1_010)
    expect(states(t, 1_010)).toEqual({ 0: 'shredding' })
    t.apply(ev('UserPromptSubmit'), 1_010 + BLOCK_RACE_MS)
    expect(states(t, 1_010 + BLOCK_RACE_MS)).toEqual({ 0: 'thinking' })
  })

  it('outro evento da sessão vale na hora (ela voltou a trabalhar)', () => {
    const t = new SessionTracker()
    t.apply(ev('PromptBlocked'), 1_000)
    t.apply(ev('PreToolUse', 'a', 'Read'), 1_500)
    expect(states(t, 1_500)).toEqual({ 0: 'reading' })
  })

  it('a janela vale só para a sessão barrada', () => {
    const t = new SessionTracker()
    t.apply(ev('PromptBlocked', 'a'), 1_000)
    t.apply(ev('UserPromptSubmit', 'b'), 1_100)
    expect(states(t, 1_100)).toEqual({ 0: 'shredding', 1: 'thinking' })
  })
})

describe('SessionTracker', () => {
  /** Estado do boneco de cada slot. */
  const states = (t: SessionTracker, now: number): Record<number, string> =>
    Object.fromEntries(t.crew(now).map((m) => [m.slot, m.state]))

  it('sem sessões, um boneco só, parado', () => {
    expect(new SessionTracker().crew(0)).toEqual([{ slot: 0, state: 'idle' }])
  })

  it('reset (trocou de conta): esquece as sessões e volta a um boneco parado, na cor de sempre', () => {
    const t = new SessionTracker()
    t.apply(ev('UserPromptSubmit', 'a'), 0)
    t.apply(ev('UserPromptSubmit', 'b'), 0)
    t.apply(ev('SessionEnd', 'a'), 1)
    t.reset()
    expect(t.crew(2)).toEqual([{ slot: 0, state: 'idle' }])
    t.apply(ev('UserPromptSubmit', 'c'), 3)
    expect(t.crew(3)).toEqual([{ slot: 0, state: 'thinking' }])
  })

  it('pensa depois do prompt, até a primeira ferramenta', () => {
    const t = new SessionTracker()
    t.apply(ev('UserPromptSubmit'), 0)
    expect(t.crew(0)).toEqual([{ slot: 0, state: 'thinking' }])
    t.apply(ev('PreToolUse', 'a', 'Read'), 1)
    expect(t.crew(1)).toEqual([{ slot: 0, state: 'reading' }])
  })

  it('PostToolUse mantém a última ferramenta (sem piscar entre uma e outra)', () => {
    const t = new SessionTracker()
    t.apply(ev('PreToolUse', 'a', 'Edit'), 0)
    t.apply(ev('PostToolUse', 'a', 'Edit'), 1)
    expect(states(t, 1)).toEqual({ 0: 'hammering' })
  })

  it('PostToolUse sem evento anterior não inventa sessão', () => {
    const t = new SessionTracker()
    t.apply(ev('PostToolUse', 'a', 'Edit'), 0)
    t.apply(ev('PreToolUse', 'b', 'Bash'), 1)
    expect(t.crew(1)).toEqual([{ slot: 0, state: 'typing' }])
  })

  it.each([
    ['Notification', 'waving'],
    ['StopFailure', 'dizzy'],
    ['Stop', 'idle']
  ] as const)('%s → %s', (name, state) => {
    const t = new SessionTracker()
    t.apply(ev('PreToolUse', 'a', 'Bash'), 0)
    t.apply(ev(name), 1)
    expect(states(t, 1)).toEqual({ 0: state })
  })

  it('SessionStart mostra o boneco parado já ao abrir; depois de /compact, ele continua no que estava', () => {
    const t = new SessionTracker()
    t.apply(ev('PreToolUse', 'a', 'Bash'), 0)
    t.apply(ev('SessionStart', 'b'), 1)
    expect(states(t, 1)).toEqual({ 0: 'typing', 1: 'idle' })
    t.apply(ev('SessionStart', 'a'), 2)
    expect(states(t, 2)).toEqual({ 0: 'typing', 1: 'idle' })
  })

  it('um boneco por sessão aberta: 1 sessão, 1 boneco; 2, 2; 3, 3 (e o caminho de volta)', () => {
    const t = new SessionTracker()
    const ids = ['a', 'b', 'c']
    ids.forEach((id, n) => {
      t.apply(ev('SessionStart', id), n)
      expect(t.crew(n)).toHaveLength(n + 1)
    })
    ids.forEach((id, n) => {
      t.apply(ev('SessionEnd', id), 10 + n)
      // A última a fechar deixa um boneco parado na cadeira: a tela nunca fica vazia.
      expect(t.crew(10 + n)).toHaveLength(Math.max(1, ids.length - n - 1))
    })
  })

  it('cada sessão tem o próprio boneco, cada um no seu estado', () => {
    const t = new SessionTracker()
    t.apply(ev('PreToolUse', 'a', 'Bash'), 0)
    t.apply(ev('PreToolUse', 'b', 'Read'), 1)
    t.apply(ev('Stop', 'c'), 2)
    expect(t.crew(2)).toEqual([
      { slot: 0, state: 'typing' },
      { slot: 1, state: 'reading' },
      { slot: 2, state: 'idle' }
    ])
  })

  it('o slot (a cor) não muda quando outra sessão fecha', () => {
    const t = new SessionTracker()
    t.apply(ev('PreToolUse', 'a', 'Bash'), 0)
    t.apply(ev('PreToolUse', 'b', 'Read'), 1)
    t.apply(ev('SessionEnd', 'a'), 2)
    expect(t.crew(2)).toEqual([{ slot: 1, state: 'reading' }])
    // Quem chega depois pega o menor slot livre.
    t.apply(ev('PreToolUse', 'c', 'Edit'), 3)
    expect(states(t, 3)).toEqual({ 0: 'hammering', 1: 'reading' })
  })

  it('sem sessões, quem fica na cadeira é o último boneco, e a próxima sessão fica com ele', () => {
    const t = new SessionTracker()
    t.apply(ev('PreToolUse', 'a', 'Bash'), 0)
    t.apply(ev('PreToolUse', 'b', 'Read'), 1)
    t.apply(ev('SessionEnd', 'a'), 2)
    t.apply(ev('SessionEnd', 'b'), 3)
    expect(t.crew(3)).toEqual([{ slot: 1, state: 'idle' }])
    t.apply(ev('UserPromptSubmit', 'c'), 4)
    expect(t.crew(4)).toEqual([{ slot: 1, state: 'thinking' }])
  })

  it(`no máximo 3 bonecos (o padrão); a sessão com o evento mais antigo cede o lugar e volta quando outra fecha`, () => {
    const t = new SessionTracker()
    t.apply(ev('PreToolUse', 'a', 'Bash'), 0)
    t.apply(ev('PreToolUse', 'b', 'Read'), 1)
    t.apply(ev('PreToolUse', 'c', 'Edit'), 2)
    t.apply(ev('PreToolUse', 'd', 'WebSearch'), 3)
    expect(t.crew(3)).toHaveLength(3)
    expect(states(t, 3)).toEqual({ 0: 'searching', 1: 'reading', 2: 'hammering' })
    t.apply(ev('SessionEnd', 'b'), 4)
    expect(states(t, 4)).toEqual({ 0: 'searching', 1: 'typing', 2: 'hammering' })
  })

  it('máximo maior: mais bonecos, cada um com o seu slot', () => {
    const t = new SessionTracker()
    t.setMax(6)
    for (let i = 0; i < 7; i++) t.apply(ev('PreToolUse', `s${i}`, 'Bash'), i)
    expect(t.crew(7).map((m) => m.slot)).toEqual([0, 1, 2, 3, 4, 5])
  })

  it('baixar o máximo: ficam as sessões mais recentes, e quem continua no lugar não troca de cor', () => {
    const t = new SessionTracker()
    t.setMax(5)
    for (let i = 0; i < 5; i++) t.apply(ev('PreToolUse', `s${i}`, 'Bash'), i)
    t.apply(ev('PreToolUse', 's0', 'Read'), 10) // s0 (slot 0) volta a ser a mais recente
    t.setMax(2)
    // As duas mais recentes: s0 (slot 0, fica) e s4 (slot 4, que deixou de existir: ganha o slot 1).
    expect(states(t, 11)).toEqual({ 0: 'reading', 1: 'typing' })
    t.setMax(3)
    expect(t.crew(12)).toHaveLength(3)
  })

  it('subir o máximo: quem esperava ganha boneco na hora', () => {
    const t = new SessionTracker()
    for (let i = 0; i < 4; i++) t.apply(ev('PreToolUse', `s${i}`, 'Bash'), i)
    expect(t.crew(4)).toHaveLength(3)
    t.setMax(4)
    expect(t.crew(5)).toHaveLength(4)
  })

  it('sem eventos por 3 min, vai para a cadeira; por 30 min, vai embora', () => {
    const t = new SessionTracker()
    t.apply(ev('PreToolUse', 'a', 'Bash'), 0)
    t.apply(ev('PreToolUse', 'b', 'Read'), 0)
    expect(states(t, IDLE_AFTER_MS - 1)).toEqual({ 0: 'typing', 1: 'reading' })
    expect(states(t, IDLE_AFTER_MS)).toEqual({ 0: 'idle', 1: 'idle' })
    t.apply(ev('PreToolUse', 'b', 'Read'), IDLE_AFTER_MS)
    expect(t.crew(GONE_AFTER_MS)).toEqual([{ slot: 1, state: 'idle' }])
  })
})

describe('SessionTracker: pergunta esperando resposta', () => {
  const states = (t: SessionTracker, now: number): Record<number, string> =>
    Object.fromEntries(t.crew(now).map((m) => [m.slot, m.state]))
  const notify = (notification_type?: string, session_id = 'a'): HookEvent => ({
    hook_event_name: 'Notification',
    session_id,
    notification_type
  })

  it.each(['AskUserQuestion', 'ExitPlanMode'])('%s levanta a placa na hora, e ela fica depois de 10 min', (tool) => {
    const t = new SessionTracker()
    t.apply(ev('PreToolUse', 'a', tool), 0)
    expect(states(t, 0)).toEqual({ 0: 'waving' })
    expect(states(t, 10 * 60_000)).toEqual({ 0: 'waving' })
    expect(states(t, GONE_AFTER_MS + 1)).toEqual({ 0: 'waving' })
  })

  it.each(['permission_prompt', 'elicitation_dialog', 'elicitation_url_dialog', 'agent_needs_input'])(
    'Notification %s: a placa fica até a resposta',
    (type) => {
      const t = new SessionTracker()
      t.apply(ev('PreToolUse', 'a', 'Bash'), 0)
      t.apply(notify(type), 6_000)
      expect(states(t, 6_000 + IDLE_AFTER_MS * 10)).toEqual({ 0: 'waving' })
    }
  )

  it('a resposta tira a placa: o PostToolUse volta a pensar, e o próximo evento vale', () => {
    const t = new SessionTracker()
    t.apply(ev('PreToolUse', 'a', 'AskUserQuestion'), 0)
    t.apply(ev('PostToolUse', 'a', 'AskUserQuestion'), 60_000)
    expect(states(t, 60_000)).toEqual({ 0: 'thinking' })
    t.apply(ev('PreToolUse', 'a', 'Edit'), 61_000)
    t.apply(ev('PostToolUse', 'a', 'Edit'), 62_000)
    expect(states(t, 62_000)).toEqual({ 0: 'hammering' })
    expect(states(t, 62_000 + IDLE_AFTER_MS)).toEqual({ 0: 'idle' })
  })

  it('permissão dada: o PostToolUse da ferramenta não deixa a placa de pé', () => {
    const t = new SessionTracker()
    t.apply(ev('PreToolUse', 'a', 'Bash'), 0)
    t.apply(notify('permission_prompt'), 6_000)
    t.apply(ev('PostToolUse', 'a', 'Bash'), 20_000)
    expect(states(t, 20_000)).toEqual({ 0: 'thinking' })
  })

  it('idle_prompt (terminou e ninguém digitou) acena um pouco e descansa, como antes', () => {
    const t = new SessionTracker()
    t.apply(ev('Stop'), 0)
    t.apply(notify('idle_prompt'), 60_000)
    expect(states(t, 60_000)).toEqual({ 0: 'waving' })
    expect(states(t, 60_000 + IDLE_AFTER_MS)).toEqual({ 0: 'idle' })
  })

  it('idle_prompt baixa a placa que ficou de pé porque o evento da resposta se perdeu', () => {
    const t = new SessionTracker()
    t.apply(ev('PreToolUse', 'a', 'AskUserQuestion'), 0)
    // O PostToolUse e o Stop se perderam (hook encerrado no timeout); 60 s depois do fim, o idle_prompt.
    t.apply(notify('idle_prompt'), 120_000)
    expect(states(t, 120_000)).toEqual({ 0: 'waving' })
    expect(states(t, 120_000 + IDLE_AFTER_MS)).toEqual({ 0: 'idle' })
  })

  describe('eventos fora de ordem (hooks em paralelo, node lento para abrir)', () => {
    it('aviso de permissão chegando depois do PostToolUse e do Stop não levanta a placa', () => {
      const t = new SessionTracker()
      t.apply(ev('PreToolUse', 'a', 'Bash'), 0)
      t.apply(ev('PostToolUse', 'a', 'Bash'), 7_000)
      t.apply(ev('Stop'), 9_000)
      t.apply(notify('permission_prompt'), 12_000)
      expect(states(t, 12_000)).toEqual({ 0: 'idle' })
    })

    it('aviso de permissão chegando depois do PostToolUse, com o turno seguindo, também não', () => {
      const t = new SessionTracker()
      t.apply(ev('PreToolUse', 'a', 'Bash'), 0)
      t.apply(ev('PostToolUse', 'a', 'Bash'), 7_000)
      t.apply(notify('permission_prompt'), 8_000)
      expect(states(t, 8_000)).toEqual({ 0: 'typing' })
    })

    it('ferramentas em paralelo: a que terminou não esconde o aviso da que espera permissão', () => {
      const t = new SessionTracker()
      t.apply(ev('PreToolUse', 'a', 'Read'), 0)
      t.apply(ev('PreToolUse', 'a', 'Bash'), 0)
      t.apply(ev('PostToolUse', 'a', 'Read'), 100)
      t.apply(notify('permission_prompt'), 6_000)
      expect(states(t, 6_000 + IDLE_AFTER_MS)).toEqual({ 0: 'waving' })
    })

    it('AskUserQuestion chegando depois do Stop não levanta a placa', () => {
      const t = new SessionTracker()
      t.apply(ev('UserPromptSubmit'), 0)
      t.apply(ev('Stop'), 20_000)
      t.apply(ev('PreToolUse', 'a', 'AskUserQuestion'), 22_000)
      expect(states(t, 22_000)).toEqual({ 0: 'idle' })
    })

    it('AskUserQuestion logo depois de outra ferramenta vale (o turno está aberto)', () => {
      const t = new SessionTracker()
      t.apply(ev('PreToolUse', 'a', 'Read'), 0)
      t.apply(ev('PostToolUse', 'a', 'Read'), 100)
      t.apply(ev('PreToolUse', 'a', 'AskUserQuestion'), 2_000)
      expect(states(t, 2_000 + IDLE_AFTER_MS)).toEqual({ 0: 'waving' })
    })

    it('depois da janela de atraso, a pergunta vale de novo (o evento que a abriria pode ter se perdido)', () => {
      const t = new SessionTracker()
      t.apply(ev('Stop'), 0)
      t.apply(ev('PreToolUse', 'a', 'AskUserQuestion'), LATE_EVENT_MS)
      expect(states(t, LATE_EVENT_MS)).toEqual({ 0: 'waving' })
      const u = new SessionTracker()
      u.apply(ev('PreToolUse', 'a', 'Bash'), 0)
      u.apply(ev('PostToolUse', 'a', 'Bash'), 1_000)
      u.apply(notify('permission_prompt'), 1_000 + LATE_EVENT_MS)
      expect(states(u, 1_000 + LATE_EVENT_MS)).toEqual({ 0: 'waving' })
    })

    it('um prompt novo depois do Stop abre o turno: a pergunta vale na hora', () => {
      const t = new SessionTracker()
      t.apply(ev('Stop'), 0)
      t.apply(ev('UserPromptSubmit'), 1_000)
      t.apply(ev('PreToolUse', 'a', 'AskUserQuestion'), 2_000)
      expect(states(t, 2_000)).toEqual({ 0: 'waving' })
    })
  })

  it('Notification sem tipo (Claude Code antigo) acena e descansa depois de 3 min', () => {
    const t = new SessionTracker()
    t.apply(notify(), 0)
    expect(states(t, IDLE_AFTER_MS - 1)).toEqual({ 0: 'waving' })
    expect(states(t, IDLE_AFTER_MS)).toEqual({ 0: 'idle' })
  })

  it('Notification informativa (login feito, agente terminou) não mexe no boneco', () => {
    const t = new SessionTracker()
    t.apply(ev('PreToolUse', 'a', 'Read'), 0)
    t.apply(notify('auth_success'), 1)
    t.apply(notify('agent_completed'), 2)
    expect(states(t, 2)).toEqual({ 0: 'reading' })
  })

  it('o teto: terminal fechado sem SessionEnd não deixa a placa para sempre', () => {
    const t = new SessionTracker()
    t.apply(ev('PreToolUse', 'a', 'AskUserQuestion'), 0)
    t.apply(ev('PreToolUse', 'b', 'Read'), ASKING_GONE_AFTER_MS - 1)
    expect(states(t, ASKING_GONE_AFTER_MS - 1)).toEqual({ 0: 'waving', 1: 'reading' })
    expect(states(t, ASKING_GONE_AFTER_MS)).toEqual({ 1: 'reading' })
  })

  it('sem lugar para todos, quem espera resposta não cede o boneco', () => {
    const t = new SessionTracker()
    t.apply(ev('PreToolUse', 'a', 'AskUserQuestion'), 0)
    t.apply(ev('PreToolUse', 'b', 'Bash'), 1)
    t.apply(ev('PreToolUse', 'c', 'Read'), 2)
    t.apply(ev('PreToolUse', 'd', 'Edit'), 3)
    expect(states(t, 3)).toEqual({ 0: 'waving', 1: 'hammering', 2: 'reading' })
  })
})

describe('sameCrew', () => {
  it('compara slot e estado de cada boneco', () => {
    const a = [{ slot: 0, state: 'idle' as const }]
    expect(sameCrew(a, [{ slot: 0, state: 'idle' }])).toBe(true)
    expect(sameCrew(a, [{ slot: 1, state: 'idle' }])).toBe(false)
    expect(sameCrew(a, [{ slot: 0, state: 'typing' }])).toBe(false)
    expect(sameCrew(a, [...a, { slot: 1, state: 'idle' }])).toBe(false)
  })
})
