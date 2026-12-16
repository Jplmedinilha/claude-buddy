/**
 * Contas do Claude Code: cada pasta de configuração (`~/.claude`, `~/.claude-my`… ou uma que o usuário apontou) é uma
 * conta, com o próprio login (`.credentials.json`) e o próprio `settings.json`. Aqui ficam só as regras, sem disco.
 */

/** Uma pasta de configuração do Claude Code. `label` é o nome da pasta, como aparece na bandeja e no card. */
export interface Account {
  dir: string
  label: string
}

/** Pasta do home que pode ser uma conta: `.claude` ou `.claude-<algo>`. */
export const isAccountName = (name: string): boolean => /^\.claude(-.+)?$/.test(name)

/** Forma de comparar caminhos do Windows: sem diferença de maiúsculas, `\` igual a `/`, sem a barra no fim. */
export const normalizeDir = (dir: string): string => dir.replace(/[\\/]+/g, '/').replace(/\/$/, '').toLowerCase()

export const sameDir = (a: string, b: string): boolean => normalizeDir(a) === normalizeDir(b)

/** Nome da pasta (o último pedaço do caminho). */
export function accountLabel(dir: string): string {
  const parts = dir.split(/[\\/]+/).filter(Boolean)
  return parts.at(-1) ?? dir
}

/** A ordem da bandeja: `.claude` primeiro, as outras do home em ordem alfabética, e as adicionadas no fim. Sem repetir. */
export function sortAccounts(found: Account[], extra: Account[]): Account[] {
  const home = [...found].sort((a, b) => {
    if (a.label === '.claude') return -1
    if (b.label === '.claude') return 1
    return a.label.localeCompare(b.label)
  })
  const out: Account[] = []
  for (const acc of [...home, ...extra]) if (!out.some((o) => sameDir(o.dir, acc.dir))) out.push(acc)
  return out
}

/** A conta ativa: a salva, se ainda existe; senão a padrão (`~/.claude`); senão a primeira. `null` sem contas. */
export function chooseAccount(accounts: Account[], saved: string | undefined, defaultDir: string): Account | null {
  const find = (dir: string | undefined): Account | undefined => (dir ? accounts.find((a) => sameDir(a.dir, dir)) : undefined)
  return find(saved) ?? find(defaultDir) ?? accounts[0] ?? null
}

/** O evento veio da conta ativa? Hook antigo, sem a pasta, conta como a padrão (`~/.claude`). */
export const isFromAccount = (configDir: string | undefined, active: string, defaultDir: string): boolean =>
  sameDir(configDir ?? defaultDir, active)
