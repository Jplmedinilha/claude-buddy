import { describe, expect, it } from 'vitest'
import { matchesSearch, normalizeSearch } from './search'

describe('normalizeSearch', () => {
  it('tira acento, maiúsculas e espaço sobrando', () => {
    expect(normalizeSearch('  Segurança   do  EXPEDIENTE ')).toBe('seguranca do expediente')
  })
})

describe('matchesSearch', () => {
  it('busca vazia ou só com espaço mostra tudo', () => {
    expect(matchesSearch('', 'Tema')).toBe(true)
    expect(matchesSearch('   ', 'Tema')).toBe(true)
  })
  it('acha no nome ou na explicação, sem acento e sem maiúscula', () => {
    expect(matchesSearch('seguranca', 'Segurança')).toBe(true)
    expect(matchesSearch('spotify', 'Reagir à música', 'Fone e dança quando o Spotify está tocando.')).toBe(true)
    expect(matchesSearch('CPF', 'Filtro de dados pessoais', 'procura CPF e cartão')).toBe(true)
  })
  it('cada palavra precisa aparecer, em qualquer ordem, em qualquer um dos textos', () => {
    expect(matchesSearch('uso notif', 'Notificação', 'Avisa quando o uso passa do alerta.')).toBe(true)
    expect(matchesSearch('uso teams', 'Notificação', 'Avisa quando o uso passa do alerta.')).toBe(false)
  })
  it('ignora texto ausente', () => {
    expect(matchesSearch('tema', 'Tema', undefined)).toBe(true)
    expect(matchesSearch('dica', 'Tema', undefined)).toBe(false)
  })
})
