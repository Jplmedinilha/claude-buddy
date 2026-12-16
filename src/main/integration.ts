// Liga o app aos hooks do Claude Code sem precisar do repositório (app instalado ou portátil).
// O hook é copiado para a pasta de dados do app: o portátil roda de uma pasta temporária que muda.
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import hookSource from '../../hooks/buddy-hook.js?raw'
import { hasHooks, hookCommand, mergeHooks, removeHooks, updateSettingsFile } from '../../scripts/hooks.mjs'

export { settingsPath } from '../../scripts/hooks.mjs'

type Result = { changed: boolean; backup: string | null }

/** Copia o hook e o registra em todos os eventos (backup do settings.json antes de gravar). */
export function installIntegration(settingsFile: string, hookFile: string): Result {
  mkdirSync(dirname(hookFile), { recursive: true })
  writeFileSync(hookFile, hookSource)
  return updateSettingsFile(settingsFile, (s) => mergeHooks(s, hookCommand(hookFile)))
}

/** Tira os nossos hooks; os de terceiros ficam. */
export function uninstallIntegration(settingsFile: string): Result {
  return updateSettingsFile(settingsFile, removeHooks)
}

export function isIntegrationInstalled(settingsFile: string): boolean {
  try {
    return hasHooks(JSON.parse(readFileSync(settingsFile, 'utf8')))
  } catch {
    return false
  }
}

/** Depois de atualizar o app, a cópia do hook pode estar velha. Sem cópia, não faz nada. */
export function refreshHookCopy(hookFile: string): void {
  try {
    if (existsSync(hookFile) && readFileSync(hookFile, 'utf8') !== hookSource) writeFileSync(hookFile, hookSource)
  } catch (err) {
    console.warn('[integração] falha ao atualizar o hook:', err)
  }
}

/** O hook roda com o `node` do PATH (o mesmo que o Claude Code enxerga). */
export function hasNode(): boolean {
  const r = spawnSync('node', ['--version'], { windowsHide: true, timeout: 5000 })
  return !r.error && r.status === 0
}
