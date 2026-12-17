import { describe, expect, it } from 'vitest'
import { isLang, langFor, LANGS, strings } from './i18n'

describe('langFor', () => {
  it('português do Windows vira pt; o resto, inglês', () => {
    expect(langFor('pt-BR')).toBe('pt')
    expect(langFor('pt-PT')).toBe('pt')
    expect(langFor('PT')).toBe('pt')
    expect(langFor('en-US')).toBe('en')
    expect(langFor('es-ES')).toBe('en')
    expect(langFor(undefined)).toBe('en')
  })
})

it('isLang só aceita os idiomas conhecidos (o settings.json pode vir com qualquer coisa)', () => {
  expect(LANGS.every(isLang)).toBe(true)
  expect(isLang('fr')).toBe(false)
  expect(isLang(1)).toBe(false)
  expect(isLang(null)).toBe(false)
})

it('os dois idiomas têm todos os textos preenchidos', () => {
  const flat = (o: object): [string, unknown][] =>
    Object.entries(o).flatMap(([k, v]): [string, unknown][] =>
      v && typeof v === 'object' ? flat(v).map(([k2, v2]) => [`${k}.${k2}`, v2]) : [[k, v]]
    )
  const [pt, en] = LANGS.map((l) => flat(strings(l)))
  expect(en.map(([k]) => k)).toEqual(pt.map(([k]) => k))
  for (const [k, v] of [...pt, ...en]) expect(v, k).toSatisfy((x: unknown) => typeof x === 'function' || (typeof x === 'string' && x.length > 0))
})
