// Acha as contas do Claude Code no disco: pastas `.claude` e `.claude-*` do home, mais as que o usuário adicionou.
import * as nodeFs from 'node:fs'
import { join } from 'node:path'
import { accountLabel, isAccountName, sortAccounts, type Account } from '../shared/accounts'

/** O pedaço do `fs` usado aqui (injetado nos testes). */
export interface AccountFs {
  existsSync(path: string): boolean
  readdirSync(path: string, opts: { withFileTypes: true }): { name: string; isDirectory(): boolean }[]
}

/** Uma pasta é conta se tem o login do Claude Code. */
export const hasCredentials = (dir: string, fs: AccountFs = nodeFs): boolean => {
  try {
    return fs.existsSync(join(dir, '.credentials.json'))
  } catch {
    return false
  }
}

/**
 * As contas, na ordem da bandeja. Pasta adicionada que sumiu ou perdeu o login fica de fora (mas continua salva:
 * volta sozinha quando reaparecer). Erro ao ler o home vira "nenhuma conta", nunca exceção.
 */
export function findAccounts(home: string, extra: readonly string[], fs: AccountFs = nodeFs): Account[] {
  let found: Account[] = []
  try {
    found = fs
      .readdirSync(home, { withFileTypes: true })
      .filter((d) => d.isDirectory() && isAccountName(d.name) && hasCredentials(join(home, d.name), fs))
      .map((d) => ({ dir: join(home, d.name), label: d.name }))
  } catch {
    // home ilegível: segue só com as adicionadas
  }
  const added = extra.filter((dir) => hasCredentials(dir, fs)).map((dir) => ({ dir, label: accountLabel(dir) }))
  return sortAccounts(found, added)
}
