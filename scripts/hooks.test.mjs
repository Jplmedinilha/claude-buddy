import { mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { EVENTS, hasHooks, hookCommand, mergeHooks, removeHooks, updateSettingsFile } from './hooks.mjs'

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
