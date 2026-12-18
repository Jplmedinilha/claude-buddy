import { describe, expect, it } from 'vitest'
import { strings } from '../../../shared/i18n'
import { blocksHint, guardTestResult, wouldBlock } from './guardText'

const t = strings('pt')
const on = { enabled: true, kinds: ['cpf', 'card'] as ('cpf' | 'card')[], files: true, mode: 'context' as const, redact: true, review: true }

describe('guardTestResult', () => {
  it('nada achado: passaria', () => {
    expect(guardTestResult([], on, t)).toBe('Passaria: nenhum dado pessoal ou segredo achado.')
  })
  it('tipo marcado: seria barrado; e avisa do que achou desmarcado', () => {
    expect(guardTestResult(['cpf'], on, t)).toBe('Seria barrado: CPF.')
    expect(guardTestResult(['cpf', 'email'], on, t)).toBe('Seria barrado: CPF. Achou também E-mail, mas está desmarcado.')
    expect(wouldBlock(['cpf', 'email'], on)).toBe(true)
  })
  it('só tipos desmarcados, ou filtro desligado: passaria, dizendo o que achou', () => {
    expect(guardTestResult(['phone'], on, t)).toBe('Passaria: achou Telefone, mas está desmarcado.')
    expect(wouldBlock(['phone'], on)).toBe(false)
    expect(guardTestResult(['cpf'], { ...on, enabled: false }, t)).toBe('Achou CPF, mas o filtro está desligado: passaria.')
    expect(wouldBlock(['cpf'], { ...on, enabled: false })).toBe(false)
  })
  it('em inglês', () => {
    expect(guardTestResult(['card'], on, strings('en'))).toBe('Would be blocked: Credit card.')
  })
})

describe('blocksHint', () => {
  it('detalha os tipos da semana, na ordem da tela, e sempre lembra o que é guardado', () => {
    expect(blocksHint({ total: 3, kinds: { email: 1, cpf: 2 }, reviewed: 0 }, t)).toBe(
      '2 × CPF, 1 × E-mail. Guarda só a hora e o tipo de dado, nunca o texto.'
    )
    expect(blocksHint({ total: 0, kinds: {}, reviewed: 0 }, t)).toBe('Guarda só a hora e o tipo de dado, nunca o texto.')
    expect(blocksHint({ total: 2, kinds: { file: 1, secret: 1 }, reviewed: 0 }, t)).toBe(
      '1 × Chaves de API e tokens, 1 × Arquivo sensível. Guarda só a hora e o tipo de dado, nunca o texto.'
    )
  })
})

describe('blocksHint: liberações', () => {
  it('as liberações pelo "Eu revisei" vêm à parte, no fim', () => {
    expect(blocksHint({ total: 1, kinds: { health: 1 }, reviewed: 2 }, t)).toBe(
      '1 × Saúde. Guarda só a hora e o tipo de dado, nunca o texto. 2 prompts liberados por "Eu revisei".'
    )
    expect(blocksHint({ total: 0, kinds: {}, reviewed: 1 }, strings('en'))).toBe(
      'Keeps only the time and the kind of data, never the text. 1 prompt sent with "I checked it".'
    )
  })
})
