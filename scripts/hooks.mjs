// Instala ou remove o hook do Claude Buddy no settings.json do Claude Code.
//   npm run hooks:install    npm run hooks:uninstall
// O merge é idempotente, preserva hooks de terceiros e faz backup antes de gravar.
import { copyFileSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

export const EVENTS = ['SessionStart', 'UserPromptSubmit', 'PreToolUse', 'PostToolUse', 'Notification', 'Stop', 'StopFailure', 'SessionEnd']
const TOOL_EVENTS = new Set(['PreToolUse', 'PostToolUse'])
/** Reconhece os nossos hooks pelo nome do script, mesmo que o projeto tenha mudado de pasta. */
const MARKER = 'buddy-hook.js'

/** Barras normais e aspas: o mesmo comando funciona no cmd e no Git Bash. */
export const hookCommand = (scriptPath) => `node "${scriptPath.replaceAll('\\', '/')}"`

const isOurs = (h) => typeof h?.command === 'string' && h.command.includes(MARKER)

/** Tira os nossos hooks; grupos e eventos que ficarem vazios somem. Não altera `settings`. */
export function removeHooks(settings) {
  const out = structuredClone(settings)
  if (!out.hooks || typeof out.hooks !== 'object') return out
  for (const [event, groups] of Object.entries(out.hooks)) {
    if (!Array.isArray(groups)) continue
    const kept = groups
      .map((g) => (Array.isArray(g?.hooks) ? { ...g, hooks: g.hooks.filter((h) => !isOurs(h)) } : g))
      .filter((g) => !Array.isArray(g?.hooks) || g.hooks.length > 0)
    if (kept.length > 0) out.hooks[event] = kept
    else delete out.hooks[event]
  }
  if (Object.keys(out.hooks).length === 0) delete out.hooks
  return out
}

/** Diz se há algum hook nosso no settings (em qualquer caminho). */
export const hasHooks = (settings) => JSON.stringify(removeHooks(settings)) !== JSON.stringify(settings)

/** Põe o nosso hook em todos os eventos (trocando versões antigas). Não altera `settings`. */
export function mergeHooks(settings, command) {
  const out = removeHooks(settings)
  out.hooks ??= {}
  for (const event of EVENTS) {
    const group = { hooks: [{ type: 'command', command, timeout: 5 }] }
    if (TOOL_EVENTS.has(event)) group.matcher = '*'
    out.hooks[event] = [...(out.hooks[event] ?? []), group]
  }
  return out
}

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
  renameSync(`${file}.tmp`, file)
  return { changed: true, backup }
}

/** Onde o Claude Code guarda as configurações do usuário. */
export const settingsPath = () => join(homedir(), '.claude', 'settings.json')

function main(action) {
  const file = settingsPath()
  const script = fileURLToPath(new URL('../hooks/buddy-hook.js', import.meta.url))
  if (action !== 'install' && action !== 'uninstall') {
    console.error('uso: node scripts/hooks.mjs install|uninstall')
    process.exit(1)
  }
  try {
    const r = updateSettingsFile(file, action === 'install' ? (s) => mergeHooks(s, hookCommand(script)) : removeHooks)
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

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main(process.argv[2])
