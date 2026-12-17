import { describe, expect, it } from 'vitest'
import { DEFAULT_GUARD, parseGuard } from './guard'

describe('parseGuard', () => {
  it('aceita a preferência inteira e põe os tipos na ordem da tela', () => {
    expect(parseGuard({ enabled: true, kinds: ['email', 'cpf'] })).toEqual({ enabled: true, kinds: ['cpf', 'email'] })
    expect(parseGuard(DEFAULT_GUARD)).toEqual(DEFAULT_GUARD)
  })
  it('descarta tipo desconhecido ou repetido', () => {
    expect(parseGuard({ enabled: false, kinds: ['rg', 'card', 'card'] })).toEqual({ enabled: false, kinds: ['card'] })
  })
  it('recusa o que não tem o formato', () => {
    expect(parseGuard(null)).toBeNull()
    expect(parseGuard('on')).toBeNull()
    expect(parseGuard({ enabled: 'sim', kinds: [] })).toBeNull()
    expect(parseGuard({ enabled: true })).toBeNull()
  })
  it('começa desligado, com CPF e cartão', () => {
    expect(DEFAULT_GUARD).toEqual({ enabled: false, kinds: ['cpf', 'card'] })
  })
})
