import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import { EVENTS } from '../../scripts/hooks.mjs'
import type { Account } from '../shared/accounts'
import { DEFAULT_GUARD, GUARD_KINDS } from '../shared/guard'
import {
  commandDir,
  detectWithHook,
  guardByAccount,
  guardSalt,
  guardState,
  readGuardBlocks,
  installEverywhere,
  installGuardEverywhere,
  installIntegration,
  integrationState,
  isGuardInstalled,
  isIntegrationInstalled,
  refreshGuardCopy,
  refreshHookCopy,
  uninstallEverywhere,
  uninstallGuardEverywhere,
  uninstallIntegration,
  upgradeEverywhere,
  writeGuardConfig
} from './integration'

const SONAR = { matcher: 'Read', hooks: [{ type: 'command', command: 'powershell -File sonar.ps1' }] }
const HOOK_SOURCE = readFileSync(join(__dirname, '../../hooks/buddy-hook.js'), 'utf8')
const GUARD_SOURCE = readFileSync(join(__dirname, '../../hooks/buddy-guard.js'), 'utf8')

function setup(): { settings: string; hook: string } {
  const d = mkdtempSync(join(tmpdir(), 'buddy-integration-'))
  return { settings: join(d, '.claude', 'settings.json'), hook: join(d, 'userData', 'buddy-hook.js') }
}
const read = (file: string): { hooks?: Record<string, { hooks: { command: string }[] }[]> } =>
  JSON.parse(readFileSync(file, 'utf8'))

describe('installIntegration', () => {
  it('copia o hook para a pasta do app e aponta o Claude Code para a cópia', () => {
    const p = setup()
    installIntegration(p.settings, p.hook)
    expect(readFileSync(p.hook, 'utf8')).toBe(HOOK_SOURCE)
    const commands = Object.values(read(p.settings).hooks ?? {}).flat().flatMap((g) => g.hooks.map((h) => h.command))
    expect(commands.length).toBeGreaterThan(0)
    expect(new Set(commands)).toEqual(new Set([`node "${p.hook.replaceAll('\\', '/')}"`]))
    expect(isIntegrationInstalled(p.settings)).toBe(true)
  })

  it('preserva hooks de terceiros ao instalar e ao remover', () => {
    const p = setup()
    installIntegration(p.settings, p.hook) // cria a pasta .claude
    writeFileSync(p.settings, JSON.stringify({ hooks: { PreToolUse: [SONAR] } }))
    installIntegration(p.settings, p.hook)
    expect(read(p.settings).hooks?.PreToolUse).toContainEqual(SONAR)
    uninstallIntegration(p.settings)
    expect(read(p.settings)).toEqual({ hooks: { PreToolUse: [SONAR] } })
    expect(isIntegrationInstalled(p.settings)).toBe(false)
  })

  it('recusa settings.json inválido sem alterá-lo', () => {
    const p = setup()
    installIntegration(p.settings, p.hook)
    writeFileSync(p.settings, '{ quebrado')
    expect(() => installIntegration(p.settings, p.hook)).toThrow(/JSON/)
    expect(readFileSync(p.settings, 'utf8')).toBe('{ quebrado')
  })
})

// Grava várias vezes o settings.json de duas contas (com backup): com antivírus e a suíte inteira junto, passa de 5 s.
describe('várias contas', { timeout: 30_000 }, () => {
  function accounts(): { list: Account[]; hook: string } {
    const d = mkdtempSync(join(tmpdir(), 'buddy-contas-'))
    const list = ['.claude', '.claude-my'].map((label) => ({ dir: join(d, label), label }))
    for (const acc of list) {
      mkdirSync(acc.dir)
      writeFileSync(join(acc.dir, 'settings.json'), JSON.stringify({ model: acc.label, hooks: { PreToolUse: [SONAR] } }))
    }
    return { list, hook: join(d, 'userData', 'buddy-hook.js') }
  }
  const commandsOf = (dir: string): string[] =>
    Object.values(read(join(dir, 'settings.json')).hooks ?? {})
      .flat()
      .flatMap((g) => g.hooks.map((h) => h.command))
      .filter((c) => c.includes('buddy-hook.js'))

  it('instala em todas, cada uma com a própria pasta no comando, sem tocar nos hooks de terceiros', () => {
    const { list, hook } = accounts()
    const r = installEverywhere(list, hook)
    expect(r.failed).toEqual([])
    expect(r.backups).toHaveLength(2)
    for (const acc of list) {
      const commands = new Set(commandsOf(acc.dir))
      expect(commands).toEqual(new Set([`node "${hook.replaceAll('\\', '/')}" "${acc.dir.replaceAll('\\', '/')}"`]))
      expect(read(join(acc.dir, 'settings.json')).hooks?.PreToolUse).toContainEqual(SONAR)
    }
    expect(integrationState(list)).toBe('all')
  })

  it('remove de todas e deixa os hooks de terceiros e o resto do arquivo', () => {
    const { list, hook } = accounts()
    installEverywhere(list, hook)
    uninstallEverywhere(list)
    for (const acc of list) {
      expect(JSON.parse(readFileSync(join(acc.dir, 'settings.json'), 'utf8'))).toEqual({ model: acc.label, hooks: { PreToolUse: [SONAR] } })
    }
    expect(integrationState(list)).toBe('none')
  })

  it('uma conta com settings.json inválido não impede as outras e aparece como falha', () => {
    const { list, hook } = accounts()
    writeFileSync(join(list[0].dir, 'settings.json'), '{ quebrado')
    const r = installEverywhere(list, hook)
    expect(r.failed.map((f) => f.label)).toEqual(['.claude'])
    expect(commandsOf(list[1].dir)).toHaveLength(EVENTS.length)
    expect(integrationState(list)).toBe('some')
  })

  it('hook antigo, sem a pasta no comando, não conta como instalado; reinstalar troca o comando', () => {
    const { list, hook } = accounts()
    installEverywhere(list, hook)
    installIntegration(join(list[1].dir, 'settings.json'), hook)
    expect(integrationState(list)).toBe('some')
    installEverywhere(list, hook)
    expect(integrationState(list)).toBe('all')
    expect(new Set(commandsOf(list[1].dir))).toEqual(new Set([`node "${hook.replaceAll('\\', '/')}" "${list[1].dir.replaceAll('\\', '/')}"`]))
  })

  it('atualiza o hook antigo (sem async) só onde ele está, sem backup onde nada muda', () => {
    const { list, hook } = accounts()
    installIntegration(join(list[0].dir, 'settings.json'), hook, list[0].dir)
    const file = join(list[0].dir, 'settings.json')
    const old = JSON.parse(readFileSync(file, 'utf8'))
    for (const groups of Object.values(old.hooks) as { hooks: Record<string, unknown>[] }[][]) {
      for (const g of groups) for (const h of g.hooks) delete h.async
    }
    writeFileSync(file, JSON.stringify(old))
    const before = commandsOf(list[0].dir)

    const r = upgradeEverywhere(list)
    expect(r.failed).toEqual([])
    expect(r.backups).toHaveLength(1)
    const ours = Object.values(read(file).hooks ?? {}).flat().flatMap((g) => g.hooks).filter((h) => h.command.includes('buddy-hook.js'))
    expect(ours.every((h) => (h as { async?: boolean }).async === true)).toBe(true)
    expect(commandsOf(list[0].dir)).toEqual(before)
    expect(read(file).hooks?.PreToolUse).toContainEqual(SONAR)
    expect(readFileSync(join(list[1].dir, 'settings.json'), 'utf8')).toBe(JSON.stringify({ model: '.claude-my', hooks: { PreToolUse: [SONAR] } }))
    expect(upgradeEverywhere(list).backups).toEqual([])
  })

  it('o comando com a pasta de outra conta também não conta', () => {
    const { list, hook } = accounts()
    installEverywhere(list, hook)
    installIntegration(join(list[1].dir, 'settings.json'), hook, list[0].dir)
    expect(isIntegrationInstalled(join(list[1].dir, 'settings.json'), list[1].dir)).toBe(false)
    expect(isIntegrationInstalled(join(list[1].dir, 'settings.json'))).toBe(true)
  })
})

describe('commandDir', () => {
  it('acha a pasta no fim do comando, e null no comando antigo', () => {
    expect(commandDir('node "C:/app/buddy-hook.js" "C:/Users/A/.claude-my"')).toBe('C:/Users/A/.claude-my')
    expect(commandDir('node "C:/app/buddy-hook.js"')).toBeNull()
    expect(commandDir('node "C:/app/outro.js" "C:/x"')).toBeNull()
    expect(commandDir('node "C:/app/buddy-guard.js" "C:/Users/A/.claude"')).toBe('C:/Users/A/.claude')
  })
})

describe('isIntegrationInstalled', () => {
  it('é falso sem settings.json ou com JSON inválido', () => {
    const p = setup()
    expect(isIntegrationInstalled(p.settings)).toBe(false)
    installIntegration(p.settings, p.hook)
    writeFileSync(p.settings, '{ quebrado')
    expect(isIntegrationInstalled(p.settings)).toBe(false)
  })
})

describe('refreshHookCopy', () => {
  it('atualiza uma cópia antiga do hook (app atualizado)', () => {
    const p = setup()
    installIntegration(p.settings, p.hook)
    writeFileSync(p.hook, '// versão antiga')
    refreshHookCopy(p.hook)
    expect(readFileSync(p.hook, 'utf8')).toBe(HOOK_SOURCE)
  })

  it('não cria a cópia se a integração nunca foi instalada', () => {
    const p = setup()
    refreshHookCopy(p.hook)
    expect(() => readFileSync(p.hook)).toThrow()
  })
})

// Cada teste grava várias vezes o settings.json de duas contas (com backup): devagar com a suíte inteira rodando junto.
describe('filtro de dados pessoais nas contas', { timeout: 30_000 }, () => {
  const created: string[] = []
  afterAll(() => created.forEach((d) => rmSync(d, { recursive: true, force: true })))

  function accounts(): { list: Account[]; guard: string; config: string } {
    const d = mkdtempSync(join(tmpdir(), 'buddy-filtro-'))
    created.push(d)
    const list = ['.claude', '.claude-my'].map((label) => ({ dir: join(d, label), label }))
    for (const acc of list) {
      mkdirSync(acc.dir)
      writeFileSync(join(acc.dir, 'settings.json'), JSON.stringify({ model: acc.label, hooks: { PreToolUse: [SONAR] } }))
    }
    return { list, guard: join(d, 'userData', 'buddy-guard.js'), config: join(d, 'userData', 'buddy-guard.json') }
  }
  const guardOf = (dir: string): { command: string; timeout?: number; async?: boolean }[] =>
    (read(join(dir, 'settings.json')).hooks?.UserPromptSubmit ?? [])
      .flatMap((g) => g.hooks)
      .filter((h) => h.command.includes('buddy-guard.js'))

  it('a lista de tipos é a mesma no hook e no app', () => {
    const hook = createRequire(import.meta.url)('../../hooks/buddy-guard.js') as { KINDS: string[]; DEFAULT_KINDS: string[] }
    expect(hook.KINDS).toEqual([...GUARD_KINDS])
    expect(hook.DEFAULT_KINDS).toEqual(DEFAULT_GUARD.kinds)
  })

  it('copia o filtro e o instala síncrono em todas as contas, com a pasta de cada uma, sem tocar no resto', () => {
    const { list, guard } = accounts()
    const r = installGuardEverywhere(list, guard)
    expect(r.failed).toEqual([])
    expect(readFileSync(guard, 'utf8')).toBe(GUARD_SOURCE)
    for (const acc of list) {
      expect(guardOf(acc.dir)).toEqual([
        { type: 'command', command: `node "${guard.replaceAll('\\', '/')}" "${acc.dir.replaceAll('\\', '/')}"`, timeout: 10 }
      ])
      expect(read(join(acc.dir, 'settings.json')).hooks?.PreToolUse).toContainEqual(SONAR)
    }
    expect(guardState(list)).toBe('all')
    expect(integrationState(list)).toBe('none')
    expect(installGuardEverywhere(list, guard).backups).toEqual([])
  })

  it('com os arquivos sensíveis, registra o PreToolUse do Read e do Grep; sem eles, tira', () => {
    const { list, guard } = accounts()
    const preTool = (dir: string): { matcher?: string; hooks: { command: string }[] }[] =>
      (read(join(dir, 'settings.json')).hooks?.PreToolUse ?? []) as { matcher?: string; hooks: { command: string }[] }[]
    installGuardEverywhere(list, guard, true)
    for (const acc of list) {
      expect(preTool(acc.dir)).toContainEqual(SONAR)
      expect(preTool(acc.dir).find((g) => g.hooks[0].command.includes('buddy-guard.js'))?.matcher).toBe('Read|Grep')
    }
    expect(guardState(list)).toBe('all')
    installGuardEverywhere(list, guard, false)
    for (const acc of list) expect(preTool(acc.dir)).toEqual([SONAR])
  })

  it('desligar a integração não tira o filtro, e desligar o filtro não tira a integração', () => {
    const { list, guard } = accounts()
    const hook = join(dirname(guard), 'buddy-hook.js')
    installEverywhere(list, hook)
    installGuardEverywhere(list, guard)
    uninstallEverywhere(list)
    expect(guardState(list)).toBe('all')
    installEverywhere(list, hook)
    uninstallGuardEverywhere(list)
    expect(guardState(list)).toBe('none')
    expect(integrationState(list)).toBe('all')
    uninstallEverywhere(list)
    for (const acc of list) {
      expect(JSON.parse(readFileSync(join(acc.dir, 'settings.json'), 'utf8'))).toEqual({ model: acc.label, hooks: { PreToolUse: [SONAR] } })
    }
  })

  it('uma conta com settings.json inválido aparece como falha e fica de fora', () => {
    const { list, guard } = accounts()
    writeFileSync(join(list[0].dir, 'settings.json'), '{ quebrado')
    const r = installGuardEverywhere(list, guard)
    expect(r.failed.map((f) => f.label)).toEqual(['.claude'])
    expect(guardState(list)).toBe('some')
    expect(isGuardInstalled(join(list[1].dir, 'settings.json'), list[1].dir)).toBe(true)
    expect(guardByAccount(list).map((a) => [a.label, a.installed])).toEqual([
      ['.claude', false],
      ['.claude-my', true]
    ])
  })

  it('"Testar um texto" usa a detecção do próprio hook: todos os tipos, e a versão mascarada e o código dos ligados', () => {
    const config = { kinds: DEFAULT_GUARD.kinds, mode: 'context' as const, review: true, salt: '0'.repeat(32) }
    expect(detectWithHook('ana@empresa.com e (11) 98765-4321', config).found).toEqual(['email', 'phone'])
    expect(detectWithHook('rode os testes', config)).toEqual({ found: [], redacted: null, code: null })
    const r = detectWithHook('O paciente Pedro Souza tem diabetes.', config)
    // O nome está desligado no padrão: acha, mas só mascara a saúde.
    expect(r.found).toEqual(['name', 'health'])
    expect(r.redacted).toBe('O paciente Pedro Souza tem [HEALTH-1].')
    expect(r.code).toMatch(/^[0-9A-Z]{4}$/)
    expect(detectWithHook('O paciente Pedro Souza tem diabetes.', { ...config, review: false }).code).toBeNull()
    expect(detectWithHook('tratamento de diabetes', { ...config, mode: 'strict' }).found).toEqual(['health'])
  })

  it('lê o contador de bloqueios e apaga o que passou de 30 dias', () => {
    const { config } = accounts()
    const log = join(dirname(config), 'buddy-guard-log.jsonl')
    expect(readGuardBlocks(log)).toEqual({ total: 0, kinds: {}, reviewed: 0 })
    const now = 200 * 86_400_000
    const recent = JSON.stringify({ at: now - 1000, kinds: ['cpf'] })
    mkdirSync(dirname(log), { recursive: true })
    writeFileSync(log, `${recent}\n${JSON.stringify({ at: now - 40 * 86_400_000, kinds: ['card'] })}\n`)
    expect(readGuardBlocks(log, now)).toEqual({ total: 1, kinds: { cpf: 1 }, reviewed: 0 })
    expect(readFileSync(log, 'utf8')).toBe(`${recent}\n`)
  })

  it('grava a configuração que o hook lê, e o sal fica o mesmo', () => {
    const { config } = accounts()
    const salt = guardSalt(config)
    expect(salt).toMatch(/^[0-9a-f]{32}$/)
    // Sem arquivo, cada chamada sorteia: só o gravado é mantido.
    expect(guardSalt(config)).not.toBe(salt)
    const written = { kinds: ['cpf', 'email'] as const, lang: 'en' as const, files: true, mode: 'strict' as const, copy: false, review: true, salt }
    writeGuardConfig(config, written)
    expect(JSON.parse(readFileSync(config, 'utf8'))).toEqual(written)
    expect(guardSalt(config)).toBe(salt)
    const hook = createRequire(import.meta.url)('../../hooks/buddy-guard.js') as { readConfig(f: string): unknown }
    expect(hook.readConfig(config)).toEqual({ kinds: ['cpf', 'email'], lang: 'en', files: true, mode: 'strict', copy: false, review: true, salt })
  })

  it('atualiza uma cópia antiga do filtro, e não cria cópia que não existia', () => {
    const { guard } = accounts()
    refreshGuardCopy(guard)
    expect(() => readFileSync(guard)).toThrow()
    installGuardEverywhere([], guard)
    writeFileSync(guard, '// versão antiga')
    refreshGuardCopy(guard)
    expect(readFileSync(guard, 'utf8')).toBe(GUARD_SOURCE)
  })
})
