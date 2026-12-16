import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { installIntegration, isIntegrationInstalled, refreshHookCopy, uninstallIntegration } from './integration'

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
