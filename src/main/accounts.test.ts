import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { findAccounts, hasCredentials, type AccountFs } from './accounts'

/** Um home de mentira com pastas `.claude*` (com ou sem login) e outras coisas. */
function home(): string {
  const h = mkdtempSync(join(tmpdir(), 'buddy-home-'))
  const folder = (name: string, login: boolean): void => {
    mkdirSync(join(h, name))
    if (login) writeFileSync(join(h, name, '.credentials.json'), '{}')
  }
  folder('.claude-my', true)
  folder('.claude', true)
  folder('.claude-sem-login', false)
  folder('.claudeX', true)
  folder('Documents', true)
  writeFileSync(join(h, '.claude-arquivo'), 'não é pasta')
  return h
}

describe('findAccounts', () => {
  it('acha .claude e .claude-* com login, .claude primeiro, e ignora o resto', () => {
    const h = home()
    expect(findAccounts(h, [])).toEqual([
      { dir: join(h, '.claude'), label: '.claude' },
      { dir: join(h, '.claude-my'), label: '.claude-my' }
    ])
  })

  it('inclui as pastas adicionadas que têm login, no fim, sem repetir as do home', () => {
    const h = home()
    const extra = mkdtempSync(join(tmpdir(), 'buddy-extra-'))
    writeFileSync(join(extra, '.credentials.json'), '{}')
    const gone = join(h, 'sumiu')
    const labels = findAccounts(h, [extra, gone, join(h, '.claude-my')]).map((a) => a.dir)
    expect(labels).toEqual([join(h, '.claude'), join(h, '.claude-my'), extra])
  })

  it('home ilegível: nenhuma conta, sem exceção', () => {
    const broken: AccountFs = {
      existsSync: () => false,
      readdirSync: () => {
        throw new Error('EACCES')
      }
    }
    expect(findAccounts('C:\\Users\\ninguem', [], broken)).toEqual([])
  })
})

describe('hasCredentials', () => {
  it('é a presença do .credentials.json', () => {
    const h = home()
    expect(hasCredentials(join(h, '.claude'))).toBe(true)
    expect(hasCredentials(join(h, '.claude-sem-login'))).toBe(false)
  })
})
