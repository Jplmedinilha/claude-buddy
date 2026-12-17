// Liga o app aos hooks do Claude Code sem precisar do repositório (app instalado ou portátil).
// O hook é copiado para a pasta de dados do app: o portátil roda de uma pasta temporária que muda.
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import hookSource from '../../hooks/buddy-hook.js?raw'
import { hookCommand, mergeHooks, ourCommands, removeHooks, settingsPath, updateSettingsFile, upgradeHooks } from '../../scripts/hooks.mjs'
import { sameDir, type Account } from '../shared/accounts'

type Result = { changed: boolean; backup: string | null }

/**
 * Copia o hook e o registra em todos os eventos (backup do settings.json antes de gravar). Com `configDir`, o comando
 * leva a pasta da conta, que o hook repassa ao widget.
 */
export function installIntegration(settingsFile: string, hookFile: string, configDir?: string): Result {
  mkdirSync(dirname(hookFile), { recursive: true })
  writeFileSync(hookFile, hookSource)
  return updateSettingsFile(settingsFile, (s) => mergeHooks(s, hookCommand(hookFile, configDir)))
}

/** Tira os nossos hooks; os de terceiros ficam. */
export function uninstallIntegration(settingsFile: string): Result {
  return updateSettingsFile(settingsFile, removeHooks)
}

/** A pasta da conta que vai no fim do comando do hook. `null` no comando antigo, sem a pasta. */
export function commandDir(command: string): string | null {
  return /buddy-hook\.js"\s+"([^"]+)"\s*$/.exec(command)?.[1] ?? null
}

/**
 * O hook está no settings.json? Com `configDir`, só vale o comando que leva essa pasta: um hook antigo, sem ela,
 * mandaria os eventos como se fossem de `~/.claude` e precisa ser reinstalado.
 */
export function isIntegrationInstalled(settingsFile: string, configDir?: string): boolean {
  try {
    const commands = ourCommands(JSON.parse(readFileSync(settingsFile, 'utf8')))
    if (commands.length === 0) return false
    return !configDir || commands.every((c) => {
      const dir = commandDir(c)
      return dir !== null && sameDir(dir, configDir)
    })
  } catch {
    return false
  }
}

/** O que aconteceu em cada conta ao ligar ou desligar a integração em todas. */
export interface EverywhereResult {
  backups: string[]
  /** Contas que falharam (ex.: settings.json inválido), com o motivo. As outras seguem. */
  failed: { label: string; message: string }[]
}

function everywhere(accounts: readonly Account[], apply: (acc: Account) => Result): EverywhereResult {
  const out: EverywhereResult = { backups: [], failed: [] }
  for (const acc of accounts) {
    try {
      const r = apply(acc)
      if (r.backup) out.backups.push(r.backup)
    } catch (err) {
      out.failed.push({ label: acc.label, message: err instanceof Error ? err.message : String(err) })
    }
  }
  return out
}

/** Liga a integração em todas as contas: cada uma recebe o comando com a própria pasta. */
export const installEverywhere = (accounts: readonly Account[], hookFile: string): EverywhereResult =>
  everywhere(accounts, (acc) => installIntegration(settingsPath(acc.dir), hookFile, acc.dir))

/** Tira os nossos hooks de todas as contas; os de terceiros ficam. */
export const uninstallEverywhere = (accounts: readonly Account[]): EverywhereResult =>
  everywhere(accounts, (acc) => uninstallIntegration(settingsPath(acc.dir)))

/**
 * Põe o `async` nos hooks instalados por versões antigas, em todas as contas. Conta sem os nossos hooks, ou já
 * atualizada, não é regravada (nem ganha backup).
 */
export const upgradeEverywhere = (accounts: readonly Account[]): EverywhereResult =>
  everywhere(accounts, (acc) => updateSettingsFile(settingsPath(acc.dir), upgradeHooks))

/** A integração (com a pasta certa no comando) está em todas as contas, em algumas ou em nenhuma. Sem contas, "nenhuma". */
export function integrationState(accounts: readonly Account[]): 'all' | 'some' | 'none' {
  const on = accounts.filter((acc) => isIntegrationInstalled(settingsPath(acc.dir), acc.dir)).length
  if (on === 0) return 'none'
  return on === accounts.length ? 'all' : 'some'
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
