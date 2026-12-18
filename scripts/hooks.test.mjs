import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  EVENTS,
  GUARD_TIMEOUT_S,
  GUARD_TOOLS,
  guardCommands,
  hasHooks,
  hookCommand,
  mergeGuard,
  mergeHooks,
  ourCommands,
  removeGuard,
  removeHooks,
  renameRetrying,
  settingsPath,
  updateSettingsFile,
  upgradeHooks
} from './hooks.mjs'

const CMD = 'node "C:/app/hooks/buddy-hook.js"'
const SONAR = { matcher: 'Read', hooks: [{ type: 'command', command: 'powershell -File sonar.ps1', timeout: 60 }] }
const third = () => ({ model: 'opus', hooks: { PreToolUse: [SONAR] } })

const ours = (settings) =>
  Object.values(settings.hooks ?? {})
    .flat()
    .flatMap((g) => g.hooks)
    .filter((h) => h.command.includes('buddy-hook.js'))

describe('hookCommand', () => {
  it('usa barras normais e aspas (funciona no cmd e no Git Bash)', () => {
    expect(hookCommand('C:\\a b\\hooks\\buddy-hook.js')).toBe('node "C:/a b/hooks/buddy-hook.js"')
  })
  it('passa a pasta da conta como argumento, com barras normais e sem barra no fim', () => {
    expect(hookCommand('C:\\app\\buddy-hook.js', 'C:\\Users\\ana\\.claude-my\\')).toBe(
      'node "C:/app/buddy-hook.js" "C:/Users/ana/.claude-my"'
    )
  })
})

describe('settingsPath', () => {
  it('é o settings.json da pasta da conta', () => {
    expect(settingsPath(join('C:', 'contas', '.claude-my'))).toBe(join('C:', 'contas', '.claude-my', 'settings.json'))
  })
})

describe('mergeHooks', () => {
  it('adiciona o hook em todos os eventos, sem mexer no resto', () => {
    const s = mergeHooks(third(), CMD)
    expect(s.model).toBe('opus')
    expect(s.hooks.PreToolUse).toContainEqual(SONAR)
    for (const e of EVENTS) {
      expect(s.hooks[e].some((g) => g.hooks.some((h) => h.command === CMD))).toBe(true)
    }
    expect(ours(s)).toHaveLength(EVENTS.length)
  })
  it('é idempotente', () => {
    const once = mergeHooks(third(), CMD)
    expect(mergeHooks(once, CMD)).toEqual(once)
  })
  it('reinstalar com a pasta da conta troca o comando antigo (sem a pasta) e continua idempotente', () => {
    const withDir = hookCommand('C:/app/buddy-hook.js', 'C:/Users/ana/.claude-my')
    const s = mergeHooks(mergeHooks(third(), CMD), withDir)
    expect(ours(s).every((h) => h.command === withDir)).toBe(true)
    expect(ours(s)).toHaveLength(EVENTS.length)
    expect(mergeHooks(s, withDir)).toEqual(s)
    expect(s.hooks.PreToolUse).toContainEqual(SONAR)
  })
  it('troca o caminho antigo se o projeto mudou de pasta', () => {
    const s = mergeHooks(mergeHooks(third(), 'node "D:/velho/hooks/buddy-hook.js"'), CMD)
    expect(ours(s).every((h) => h.command === CMD)).toBe(true)
    expect(ours(s)).toHaveLength(EVENTS.length)
  })
  it('não altera o objeto recebido', () => {
    const s = third()
    mergeHooks(s, CMD)
    expect(s).toEqual(third())
  })
  it('funciona em settings vazio', () => {
    expect(ours(mergeHooks({}, CMD))).toHaveLength(EVENTS.length)
  })
  it('instala em segundo plano (async): o Claude Code não espera o hook', () => {
    expect(ours(mergeHooks(third(), CMD)).every((h) => h.async === true)).toBe(true)
  })
})

describe('upgradeHooks', () => {
  /** Como as versões até a 0.5.1 instalavam: sem `async`. */
  const old = () => {
    const s = mergeHooks(third(), CMD)
    for (const h of ours(s)) delete h.async
    return s
  }

  it('liga o async nos nossos hooks sem mudar o comando nem os de terceiros', () => {
    const s = upgradeHooks(old())
    expect(ours(s)).toHaveLength(EVENTS.length)
    expect(ours(s).every((h) => h.async === true && h.command === CMD)).toBe(true)
    expect(s.hooks.PreToolUse).toContainEqual(SONAR)
    expect(s.model).toBe('opus')
  })
  it('é idempotente e não muda o que já está atualizado', () => {
    const current = mergeHooks(third(), CMD)
    expect(upgradeHooks(current)).toEqual(current)
    expect(upgradeHooks(upgradeHooks(old()))).toEqual(upgradeHooks(old()))
  })
  it('não altera o objeto recebido e aguenta settings sem hooks ou quebrado', () => {
    const s = old()
    upgradeHooks(s)
    expect(s).toEqual(old())
    expect(upgradeHooks(third())).toEqual(third())
    expect(upgradeHooks({})).toEqual({})
    expect(upgradeHooks({ hooks: 'quebrado' })).toEqual({ hooks: 'quebrado' })
  })
})

describe('removeHooks', () => {
  it('tira só os nossos e limpa o que ficou vazio', () => {
    expect(removeHooks(mergeHooks(third(), CMD))).toEqual(third())
    expect(removeHooks(mergeHooks({}, CMD))).toEqual({})
  })
  it('é idempotente', () => {
    expect(removeHooks(third())).toEqual(third())
  })
})

describe('hasHooks', () => {
  it('diz se os nossos hooks estão instalados, em qualquer caminho', () => {
    expect(hasHooks(third())).toBe(false)
    expect(hasHooks({})).toBe(false)
    expect(hasHooks(mergeHooks(third(), CMD))).toBe(true)
    expect(hasHooks(mergeHooks({}, 'node "D:/outro/buddy-hook.js"'))).toBe(true)
  })
})

describe('ourCommands', () => {
  it('lista só os comandos dos nossos hooks, um por evento', () => {
    expect(ourCommands(third())).toEqual([])
    expect(ourCommands({ hooks: 'quebrado' })).toEqual([])
    const cmds = ourCommands(mergeHooks(third(), CMD))
    expect(cmds).toHaveLength(EVENTS.length)
    expect(new Set(cmds)).toEqual(new Set([CMD]))
  })
})

describe('filtro de dados pessoais (mergeGuard, removeGuard, guardCommands)', () => {
  const GUARD = 'node "C:/app/buddy-guard.js" "C:/Users/ana/.claude"'

  it('põe um hook síncrono só no UserPromptSubmit, sem mexer no resto', () => {
    const out = mergeGuard(third(), GUARD)
    expect(out.model).toBe('opus')
    expect(out.hooks.PreToolUse).toEqual([SONAR])
    expect(out.hooks.UserPromptSubmit).toEqual([{ hooks: [{ type: 'command', command: GUARD, timeout: GUARD_TIMEOUT_S }] }])
    expect(guardCommands(out)).toEqual([GUARD])
  })
  it('com os arquivos sensíveis, põe também um PreToolUse síncrono só no Read e no Grep', () => {
    const out = mergeGuard(third(), GUARD, true)
    expect(out.hooks.PreToolUse).toEqual([
      SONAR,
      { matcher: GUARD_TOOLS, hooks: [{ type: 'command', command: GUARD, timeout: GUARD_TIMEOUT_S }] }
    ])
    expect(GUARD_TOOLS).toBe('Read|Grep')
    expect(guardCommands(out)).toEqual([GUARD, GUARD])
    // Desligar os arquivos tira só o PreToolUse do filtro; o de terceiros fica.
    expect(mergeGuard(out, GUARD, false)).toEqual(mergeGuard(third(), GUARD))
    expect(mergeGuard(out, GUARD, true)).toEqual(out)
    expect(removeGuard(out)).toEqual(third())
  })
  it('é idempotente e troca o caminho antigo', () => {
    const once = mergeGuard(third(), GUARD)
    expect(mergeGuard(once, GUARD)).toEqual(once)
    expect(guardCommands(mergeGuard(mergeGuard({}, 'node "D:/velho/buddy-guard.js"'), GUARD))).toEqual([GUARD])
  })
  it('convive com a integração: um não instala nem tira o outro', () => {
    const both = mergeGuard(mergeHooks(third(), CMD), GUARD)
    expect(ourCommands(both)).toHaveLength(EVENTS.length)
    expect(guardCommands(both)).toEqual([GUARD])
    expect(upgradeHooks(both).hooks.UserPromptSubmit.at(-1).hooks[0].async).toBeUndefined()
    expect(guardCommands(removeHooks(both))).toEqual([GUARD])
    expect(removeGuard(both)).toEqual(mergeHooks(third(), CMD))
    expect(removeGuard(mergeGuard(third(), GUARD))).toEqual(third())
  })
  it('aguenta settings sem hooks ou quebrado', () => {
    expect(guardCommands({ hooks: 'quebrado' })).toEqual([])
    expect(removeGuard({})).toEqual({})
  })
})

describe('renameRetrying', () => {
  const locked = (code) => Object.assign(new Error(code), { code })

  it('tenta de novo enquanto o arquivo está preso (EPERM do antivírus) e troca quando ele solta', () => {
    let calls = 0
    renameRetrying('a.tmp', 'a', () => {
      if (++calls < 3) throw locked('EPERM')
    })
    expect(calls).toBe(3)
  })
  it('desiste depois de algumas tentativas e apaga o temporário, sem tocar no destino', () => {
    const d = mkdtempSync(join(tmpdir(), 'buddy-rename-'))
    try {
      writeFileSync(join(d, 'a.tmp'), 'novo')
      writeFileSync(join(d, 'a'), 'velho')
      let calls = 0
      const rename = () => {
        calls++
        throw locked('EBUSY')
      }
      expect(() => renameRetrying(join(d, 'a.tmp'), join(d, 'a'), rename)).toThrow('EBUSY')
      expect(calls).toBe(10)
      expect(readdirSync(d)).toEqual(['a'])
      expect(readFileSync(join(d, 'a'), 'utf8')).toBe('velho')
    } finally {
      rmSync(d, { recursive: true, force: true })
    }
  })
  it('outro erro não é tentado de novo', () => {
    let calls = 0
    const rename = () => {
      calls++
      throw locked('ENOENT')
    }
    expect(() => renameRetrying('nao-existe.tmp', 'x', rename)).toThrow('ENOENT')
    expect(calls).toBe(1)
  })
})

describe('updateSettingsFile', () => {
  const dir = () => mkdtempSync(join(tmpdir(), 'buddy-hooks-'))

  it('faz backup antes de gravar', () => {
    const d = dir()
    const file = join(d, 'settings.json')
    writeFileSync(file, JSON.stringify(third()))
    const r = updateSettingsFile(file, (s) => mergeHooks(s, CMD))
    expect(r.changed).toBe(true)
    expect(JSON.parse(readFileSync(r.backup, 'utf8'))).toEqual(third())
    expect(ours(JSON.parse(readFileSync(file, 'utf8')))).toHaveLength(EVENTS.length)
  })
  it('não grava nem faz backup se nada mudou', () => {
    const d = dir()
    const file = join(d, 'settings.json')
    writeFileSync(file, JSON.stringify(third()))
    expect(updateSettingsFile(file, removeHooks)).toEqual({ changed: false, backup: null })
    expect(readdirSync(d)).toEqual(['settings.json'])
  })
  it('cria o arquivo se ele não existe', () => {
    const file = join(dir(), 'settings.json')
    const r = updateSettingsFile(file, (s) => mergeHooks(s, CMD))
    expect(r).toEqual({ changed: true, backup: null })
    expect(ours(JSON.parse(readFileSync(file, 'utf8')))).toHaveLength(EVENTS.length)
  })
  it('cria a pasta .claude se o Claude Code ainda não criou', () => {
    const file = join(dir(), '.claude', 'settings.json')
    expect(updateSettingsFile(file, (s) => mergeHooks(s, CMD)).changed).toBe(true)
    expect(ours(JSON.parse(readFileSync(file, 'utf8')))).toHaveLength(EVENTS.length)
  })
  it('recusa JSON inválido sem tocar no arquivo', () => {
    const d = dir()
    const file = join(d, 'settings.json')
    writeFileSync(file, '{ quebrado')
    expect(() => updateSettingsFile(file, (s) => mergeHooks(s, CMD))).toThrow(/JSON/)
    expect(readFileSync(file, 'utf8')).toBe('{ quebrado')
    expect(readdirSync(d)).toEqual(['settings.json'])
  })
})
