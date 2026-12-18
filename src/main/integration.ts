// Liga o app aos hooks do Claude Code sem precisar do repositório (app instalado ou portátil).
// O hook é copiado para a pasta de dados do app: o portátil roda de uma pasta temporária que muda.
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { runInNewContext } from 'node:vm'
import hookSource from '../../hooks/buddy-hook.js?raw'
import guardSource from '../../hooks/buddy-guard.js?raw'
import {
  guardCommands,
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
} from '../../scripts/hooks.mjs'
import { sameDir, type Account } from '../shared/accounts'
import { GUARD_KINDS, readBlocks, type GuardAccount, type GuardBlocks, type GuardKind } from '../shared/guard'
import type { Lang } from '../shared/i18n'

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

/** A pasta da conta que vai no fim do comando do hook (ou do filtro). `null` no comando antigo, sem a pasta. */
export function commandDir(command: string): string | null {
  return /buddy-(?:hook|guard)\.js"\s+"([^"]+)"\s*$/.exec(command)?.[1] ?? null
}

/** Os comandos de `pick` estão no settings.json, todos com a pasta `configDir` (se dada)? JSON inválido: não estão. */
function installedIn(settingsFile: string, pick: (s: Record<string, unknown>) => string[], configDir?: string): boolean {
  try {
    const commands = pick(JSON.parse(readFileSync(settingsFile, 'utf8')))
    if (commands.length === 0) return false
    return !configDir || commands.every((c) => {
      const dir = commandDir(c)
      return dir !== null && sameDir(dir, configDir)
    })
  } catch {
    return false
  }
}

/**
 * O hook está no settings.json? Com `configDir`, só vale o comando que leva essa pasta: um hook antigo, sem ela,
 * mandaria os eventos como se fossem de `~/.claude` e precisa ser reinstalado.
 */
export const isIntegrationInstalled = (settingsFile: string, configDir?: string): boolean =>
  installedIn(settingsFile, ourCommands, configDir)

/** O filtro de dados pessoais está no settings.json (com a pasta `configDir` no comando, se dada)? */
export const isGuardInstalled = (settingsFile: string, configDir?: string): boolean =>
  installedIn(settingsFile, guardCommands, configDir)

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

function stateOf(accounts: readonly Account[], installed: (file: string, dir: string) => boolean): 'all' | 'some' | 'none' {
  const on = accounts.filter((acc) => installed(settingsPath(acc.dir), acc.dir)).length
  if (on === 0) return 'none'
  return on === accounts.length ? 'all' : 'some'
}

/** A integração (com a pasta certa no comando) está em todas as contas, em algumas ou em nenhuma. Sem contas, "nenhuma". */
export const integrationState = (accounts: readonly Account[]): 'all' | 'some' | 'none' => stateOf(accounts, isIntegrationInstalled)

/** O filtro de dados pessoais está em todas as contas, em algumas ou em nenhuma. Sem contas, "nenhuma". */
export const guardState = (accounts: readonly Account[]): 'all' | 'some' | 'none' => stateOf(accounts, isGuardInstalled)

/** Cada conta e se o filtro está nela de fato (uma conta com o `settings.json` inválido fica de fora). */
export const guardByAccount = (accounts: readonly Account[]): GuardAccount[] =>
  accounts.map((acc) => ({ dir: acc.dir, label: acc.label, installed: isGuardInstalled(settingsPath(acc.dir), acc.dir) }))

function refreshCopy(file: string, source: string): void {
  try {
    if (existsSync(file) && readFileSync(file, 'utf8') !== source) writeFileSync(file, source)
  } catch (err) {
    console.warn('[integração] falha ao atualizar a cópia de', file, err)
  }
}

/** Depois de atualizar o app, a cópia do hook pode estar velha. Sem cópia, não faz nada. */
export const refreshHookCopy = (hookFile: string): void => refreshCopy(hookFile, hookSource)

/** O mesmo para o filtro de dados pessoais. */
export const refreshGuardCopy = (guardFile: string): void => refreshCopy(guardFile, guardSource)

// ---------- filtro de dados pessoais ----------

/**
 * Copia o filtro e o registra no `UserPromptSubmit` de cada conta (e, com `files`, no `PreToolUse` do Read e do Grep),
 * com a pasta dela no comando (a mesma regra da integração). Conta que falha (JSON inválido) aparece em `failed`; as outras
 * seguem.
 */
export function installGuardEverywhere(accounts: readonly Account[], guardFile: string, files = false): EverywhereResult {
  mkdirSync(dirname(guardFile), { recursive: true })
  writeFileSync(guardFile, guardSource)
  return everywhere(accounts, (acc) =>
    updateSettingsFile(settingsPath(acc.dir), (s) => mergeGuard(s, hookCommand(guardFile, acc.dir), files))
  )
}

/** Tira o filtro de todas as contas; a integração e os hooks de terceiros ficam. */
export const uninstallGuardEverywhere = (accounts: readonly Account[]): EverywhereResult =>
  everywhere(accounts, (acc) => updateSettingsFile(settingsPath(acc.dir), removeGuard))

/**
 * Grava o que o filtro procura e em que idioma ele avisa (`buddy-guard.json`, ao lado da cópia). Lido a cada prompt:
 * mudar os tipos vale na hora, sem regravar o settings.json das contas. Troca atômica: o hook nunca lê meio arquivo.
 */
export function writeGuardConfig(configFile: string, kinds: readonly GuardKind[], lang: Lang, files = true): void {
  try {
    mkdirSync(dirname(configFile), { recursive: true })
    writeFileSync(`${configFile}.tmp`, JSON.stringify({ kinds, lang, files }))
    renameRetrying(`${configFile}.tmp`, configFile)
  } catch (err) {
    console.warn('[filtro] falha ao gravar a configuração:', err)
  }
}

/**
 * Os prompts barrados na última semana, do registro que o hook grava ao lado dele. Sem arquivo, nenhum. Linhas de mais de
 * 30 dias são apagadas aqui (troca atômica), para o arquivo não crescer para sempre.
 */
export function readGuardBlocks(logFile: string, now = Date.now()): GuardBlocks {
  let raw = ''
  try {
    raw = readFileSync(logFile, 'utf8')
  } catch {
    return { total: 0, kinds: {} }
  }
  const r = readBlocks(raw, now)
  if (r.pruned) {
    try {
      writeFileSync(`${logFile}.tmp`, r.keep.map((l) => `${l}\n`).join(''))
      renameRetrying(`${logFile}.tmp`, logFile)
    } catch (err) {
      console.warn('[filtro] falha ao limpar o registro de bloqueios:', err)
    }
  }
  return r.week
}

type HookDetect = (text: string, kinds: readonly string[]) => string[]
let hookDetect: HookDetect | null = null

/**
 * O "Testar um texto" da tela usa a detecção do próprio hook (a mesma cópia que vai para as contas), para a tela nunca
 * dizer uma coisa e o hook fazer outra. O hook roda num contexto isolado, sem `fs`, rede nem `process` de verdade: só as
 * funções puras são usadas, e o `main()` dele não roda (`require.main` não é o módulo).
 */
export function detectWithHook(text: string): GuardKind[] {
  if (!hookDetect) {
    const mod: { exports: { detect?: HookDetect } } = { exports: {} }
    runInNewContext(guardSource, { module: mod, exports: mod.exports, require: () => ({}), process: { env: {} }, __dirname: '' })
    if (typeof mod.exports.detect !== 'function') throw new Error('o filtro não exporta detect')
    hookDetect = mod.exports.detect
  }
  const found = hookDetect(text, [...GUARD_KINDS])
  return GUARD_KINDS.filter((k) => found.includes(k))
}

/** O hook roda com o `node` do PATH (o mesmo que o Claude Code enxerga). */
export function hasNode(): boolean {
  const r = spawnSync('node', ['--version'], { windowsHide: true, timeout: 5000 })
  return !r.error && r.status === 0
}
