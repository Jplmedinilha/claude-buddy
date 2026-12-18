// Instala ou remove o hook do Claude Buddy no settings.json de uma conta do Claude Code.
//   npm run hooks:install [-- pasta]    npm run hooks:uninstall [-- pasta]
// Sem pasta: CLAUDE_CONFIG_DIR, ou ~/.claude.
// O merge é idempotente, preserva hooks de terceiros e faz backup antes de gravar.
import { copyFileSync, existsSync, mkdirSync, readFileSync, renameSync, unlinkSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

export const EVENTS = ['SessionStart', 'UserPromptSubmit', 'PreToolUse', 'PostToolUse', 'Notification', 'Stop', 'StopFailure', 'SessionEnd']
const TOOL_EVENTS = new Set(['PreToolUse', 'PostToolUse'])
/** Reconhece os nossos hooks pelo nome do script, mesmo que o projeto tenha mudado de pasta. */
const MARKER = 'buddy-hook.js'
/** O filtro de dados pessoais (`hooks/buddy-guard.js`): outro script, ligado e desligado à parte da integração. */
const GUARD_MARKER = 'buddy-guard.js'
/** Segundos que o Claude Code espera o filtro. Passou disso, o prompt vai sem ele: a detecção é local e leva milissegundos. */
export const GUARD_TIMEOUT_S = 10

/** Barras normais, sem barra no fim (`\"` no fim escaparia a aspa no cmd). */
const slashes = (p) => p.replaceAll('\\', '/').replace(/\/+$/, '')

/**
 * Barras normais e aspas: o mesmo comando funciona no cmd e no Git Bash. Com `configDir`, a pasta da conta vai como
 * argumento: o hook a repassa ao widget, que segue uma conta de cada vez.
 */
export const hookCommand = (scriptPath, configDir) =>
  configDir ? `node "${slashes(scriptPath)}" "${slashes(configDir)}"` : `node "${slashes(scriptPath)}"`

const byMarker = (marker) => (h) => typeof h?.command === 'string' && h.command.includes(marker)
const isOurs = byMarker(MARKER)
const isGuard = byMarker(GUARD_MARKER)

/** Tira os hooks que `match` reconhece; grupos e eventos que ficarem vazios somem. Não altera `settings`. */
function strip(settings, match) {
  const out = structuredClone(settings)
  if (!out.hooks || typeof out.hooks !== 'object') return out
  for (const [event, groups] of Object.entries(out.hooks)) {
    if (!Array.isArray(groups)) continue
    const kept = groups
      .map((g) => (Array.isArray(g?.hooks) ? { ...g, hooks: g.hooks.filter((h) => !match(h)) } : g))
      .filter((g) => !Array.isArray(g?.hooks) || g.hooks.length > 0)
    if (kept.length > 0) out.hooks[event] = kept
    else delete out.hooks[event]
  }
  if (Object.keys(out.hooks).length === 0) delete out.hooks
  return out
}

/** Os comandos dos hooks que `match` reconhece, em todos os eventos (repetidos incluídos). */
function commands(settings, match) {
  const hooks = settings?.hooks
  if (!hooks || typeof hooks !== 'object') return []
  return Object.values(hooks)
    .filter(Array.isArray)
    .flatMap((groups) => groups.flatMap((g) => (Array.isArray(g?.hooks) ? g.hooks.filter(match) : [])))
    .map((h) => h.command)
}

/** Tira os nossos hooks (o filtro de dados pessoais fica); grupos e eventos vazios somem. Não altera `settings`. */
export const removeHooks = (settings) => strip(settings, isOurs)

/** Diz se há algum hook nosso no settings (em qualquer caminho). */
export const hasHooks = (settings) => JSON.stringify(removeHooks(settings)) !== JSON.stringify(settings)

/** Os comandos dos nossos hooks, em todos os eventos (repetidos incluídos). */
export const ourCommands = (settings) => commands(settings, isOurs)

/**
 * Põe o nosso hook em todos os eventos (trocando versões antigas). Não altera `settings`.
 * `async`: o Claude Code não espera o hook. Ele nunca responde nada, e só abrir o `node` leva mais de 1 s em máquinas
 * com antivírus corporativo: sem isso, cada ferramenta esperava o hook e às vezes estourava o `timeout`.
 */
export function mergeHooks(settings, command) {
  const out = removeHooks(settings)
  out.hooks ??= {}
  for (const event of EVENTS) {
    const group = { hooks: [{ type: 'command', command, timeout: 5, async: true }] }
    if (TOOL_EVENTS.has(event)) group.matcher = '*'
    out.hooks[event] = [...(out.hooks[event] ?? []), group]
  }
  return out
}

/**
 * Liga o `async` nos nossos hooks instalados por versões antigas, sem mudar o comando (que pode apontar para o
 * repositório, instalado pelo npm) nem os hooks de terceiros. Não altera `settings`.
 */
export function upgradeHooks(settings) {
  const out = structuredClone(settings)
  const hooks = out?.hooks
  if (!hooks || typeof hooks !== 'object') return out
  for (const groups of Object.values(hooks)) {
    if (!Array.isArray(groups)) continue
    for (const g of groups) {
      if (Array.isArray(g?.hooks)) for (const h of g.hooks) if (isOurs(h)) h.async = true
    }
  }
  return out
}

/** As ferramentas cuja leitura o filtro de arquivos sensíveis confere (as que dizem o caminho do arquivo). */
export const GUARD_TOOLS = 'Read|Grep'

/**
 * Põe o filtro de dados pessoais no `UserPromptSubmit` (trocando versões antigas dele) e, com `files`, no `PreToolUse` de
 * `GUARD_TOOLS`. **Síncrono**, sem `async`: o Claude Code espera a resposta para decidir se o prompt (ou a leitura) vai.
 * Sem `files`, o `PreToolUse` nem é registrado: cada Read esperaria o `node` abrir à toa. Os outros hooks ficam. Não
 * altera `settings`.
 */
export function mergeGuard(settings, command, files = false) {
  const out = strip(settings, isGuard)
  out.hooks ??= {}
  const group = () => ({ hooks: [{ type: 'command', command, timeout: GUARD_TIMEOUT_S }] })
  out.hooks.UserPromptSubmit = [...(out.hooks.UserPromptSubmit ?? []), group()]
  if (files) out.hooks.PreToolUse = [...(out.hooks.PreToolUse ?? []), { matcher: GUARD_TOOLS, ...group() }]
  return out
}

/** Tira o filtro de dados pessoais; a integração e os hooks de terceiros ficam. Não altera `settings`. */
export const removeGuard = (settings) => strip(settings, isGuard)

/** Os comandos do filtro de dados pessoais (repetidos incluídos). */
export const guardCommands = (settings) => commands(settings, isGuard)

/**
 * Lê o settings.json, aplica `transform` e grava (backup antes, troca atômica). JSON inválido:
 * lança erro sem tocar no arquivo. Devolve se mudou e onde ficou o backup.
 */
export function updateSettingsFile(file, transform) {
  const exists = existsSync(file)
  const raw = exists ? readFileSync(file, 'utf8') : '{}'
  let settings
  try {
    settings = JSON.parse(raw)
  } catch (err) {
    throw new Error(`${file} não é um JSON válido; nada foi alterado (${err.message})`)
  }
  const next = transform(settings)
  if (JSON.stringify(next) === JSON.stringify(settings)) return { changed: false, backup: null }

  let backup = null
  if (exists) {
    backup = `${file}.buddy-backup-${new Date().toISOString().replace(/[:.]/g, '-')}`
    copyFileSync(file, backup)
  }
  mkdirSync(dirname(file), { recursive: true })
  writeFileSync(`${file}.tmp`, JSON.stringify(next, null, 2) + '\n')
  renameRetrying(`${file}.tmp`, file)
  return { changed: true, backup }
}

const RENAME_ATTEMPTS = 10
const RENAME_WAIT_MS = 50
/** Erros de arquivo preso por outro processo: passam sozinhos em instantes. */
const LOCKED = new Set(['EPERM', 'EACCES', 'EBUSY'])

/**
 * Troca `from` por `to`. No Windows, o antivírus ou o indexador às vezes seguram o arquivo recém-gravado por um instante
 * e a troca falha com `EPERM`: tenta de novo por até ~0,5 s. Se desistir, apaga `from` (o arquivo de destino fica como
 * estava) e lança o erro. `rename` é injetável para os testes.
 */
export function renameRetrying(from, to, rename = renameSync) {
  for (let attempt = 1; ; attempt++) {
    try {
      return rename(from, to)
    } catch (err) {
      if (attempt >= RENAME_ATTEMPTS || !LOCKED.has(err?.code)) {
        try {
          unlinkSync(from)
        } catch {
          // já não existe
        }
        throw err
      }
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, RENAME_WAIT_MS)
    }
  }
}

/** A conta padrão do Claude Code: `CLAUDE_CONFIG_DIR`, se definida, ou `~/.claude`. */
export const defaultConfigDir = () => process.env.CLAUDE_CONFIG_DIR || join(homedir(), '.claude')

/** O settings.json de uma conta (por padrão, a de `defaultConfigDir`). */
export const settingsPath = (configDir = defaultConfigDir()) => join(configDir, 'settings.json')

function main(action, dir) {
  const configDir = dir || defaultConfigDir()
  const file = settingsPath(configDir)
  const script = fileURLToPath(new URL('../hooks/buddy-hook.js', import.meta.url))
  if (action !== 'install' && action !== 'uninstall') {
    console.error('uso: node scripts/hooks.mjs install|uninstall [pasta da conta]')
    process.exit(1)
  }
  try {
    const r = updateSettingsFile(file, action === 'install' ? (s) => mergeHooks(s, hookCommand(script, configDir)) : removeHooks)
    if (!r.changed) console.log(action === 'install' ? 'Os hooks já estavam instalados.' : 'Não havia hooks do Claude Buddy.')
    else {
      console.log(action === 'install' ? `Hooks instalados em ${file}` : `Hooks removidos de ${file}`)
      if (r.backup) console.log(`Backup: ${r.backup}`)
      console.log('Se uma sessão do Claude Code já aberta não reagir, reinicie-a (ou confira em /hooks).')
    }
  } catch (err) {
    console.error(err.message)
    process.exit(1)
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main(process.argv[2], process.argv[3])
