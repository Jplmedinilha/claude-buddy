import { describe, expect, it } from 'vitest'
import { accountLabel, chooseAccount, isAccountName, isFromAccount, normalizeDir, sameDir, sortAccounts, type Account } from './accounts'

const acc = (dir: string): Account => ({ dir, label: accountLabel(dir) })
const HOME = 'C:\\Users\\ana'
const WORK = acc(`${HOME}\\.claude`)
const MY = acc(`${HOME}\\.claude-my`)
const ZED = acc(`${HOME}\\.claude-zed`)
const OTHER = acc('D:\\contas\\cliente')

describe('isAccountName', () => {
  it('aceita .claude e .claude-<algo>', () => {
    expect(isAccountName('.claude')).toBe(true)
    expect(isAccountName('.claude-my')).toBe(true)
    expect(isAccountName('.claude-trabalho-2')).toBe(true)
  })
  it.each(['.claudeX', 'claude', '.claude-', '.claude.bak', 'x.claude'])('recusa %s', (name) => {
    expect(isAccountName(name)).toBe(false)
  })
})

describe('caminhos', () => {
  it('ignora maiúsculas, o tipo da barra e a barra no fim', () => {
    expect(normalizeDir('C:\\Users\\Ana\\.claude\\')).toBe('c:/users/ana/.claude')
    expect(sameDir('C:\\Users\\Ana\\.claude-my', 'c:/users/ana/.claude-my/')).toBe(true)
    expect(sameDir('C:/Users/Ana/.claude', 'C:/Users/Ana/.claude-my')).toBe(false)
  })
  it('o nome é o último pedaço do caminho', () => {
    expect(accountLabel('C:\\Users\\ana\\.claude-my')).toBe('.claude-my')
    expect(accountLabel('C:/Users/ana/.claude-my/')).toBe('.claude-my')
  })
})

describe('sortAccounts', () => {
  it('.claude primeiro, as outras do home em ordem alfabética, as adicionadas no fim', () => {
    expect(sortAccounts([ZED, MY, WORK], [OTHER]).map((a) => a.label)).toEqual(['.claude', '.claude-my', '.claude-zed', 'cliente'])
  })
  it('uma pasta adicionada que também está no home aparece uma vez só', () => {
    expect(sortAccounts([WORK, MY], [acc('c:/users/ANA/.claude-my/')])).toEqual([WORK, MY])
  })
})

describe('chooseAccount', () => {
  const all = [WORK, MY]
  it('fica com a conta salva', () => {
    expect(chooseAccount(all, 'c:/users/ana/.claude-my', WORK.dir)).toBe(MY)
  })
  it('sem conta salva, ou se ela sumiu, usa ~/.claude', () => {
    expect(chooseAccount(all, undefined, WORK.dir)).toBe(WORK)
    expect(chooseAccount(all, `${HOME}\\.claude-velha`, WORK.dir)).toBe(WORK)
  })
  it('sem ~/.claude, usa a primeira encontrada', () => {
    expect(chooseAccount([MY, ZED], `${HOME}\\.claude-velha`, WORK.dir)).toBe(MY)
  })
  it('sem contas, nenhuma', () => {
    expect(chooseAccount([], undefined, WORK.dir)).toBeNull()
  })
})

describe('isFromAccount', () => {
  it('aceita só eventos da conta ativa', () => {
    expect(isFromAccount('C:/Users/ana/.claude-my', MY.dir, WORK.dir)).toBe(true)
    expect(isFromAccount('C:/Users/ana/.claude-my', WORK.dir, WORK.dir)).toBe(false)
  })
  it('hook antigo, sem a pasta, conta como ~/.claude', () => {
    expect(isFromAccount(undefined, WORK.dir, WORK.dir)).toBe(true)
    expect(isFromAccount(undefined, MY.dir, WORK.dir)).toBe(false)
  })
})
