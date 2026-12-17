import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { EVENTS } from '../../scripts/hooks.mjs'
import type { Account } from '../shared/accounts'
import {
  commandDir,
  installEverywhere,
  installIntegration,
  integrationState,
  isIntegrationInstalled,
  refreshHookCopy,
  uninstallEverywhere,
  uninstallIntegration,
  upgradeEverywhere
} from './integration'

const SONAR = { matcher: 'Read', hooks: [{ type: 'command', command: 'powershell -File sonar.ps1' }] }
const HOOK_SOURCE = readFileSync(join(__dirname, '../../hooks/buddy-hook.js'), 'utf8')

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

describe('várias contas', () => {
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
