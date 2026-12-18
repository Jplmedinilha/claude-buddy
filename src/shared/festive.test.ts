import { describe, expect, it } from 'vitest'
import {
  DEFAULT_FESTIVE,
  festiveOn,
  festiveWindow,
  parseFestive,
  pendingFestive,
  spanFrom,
  type FestiveKind,
  type FestivePrefs
} from './festive'

const on = (y: number, m: number, d: number, h = 12, min = 0) => festiveOn(new Date(y, m - 1, d, h, min), DEFAULT_FESTIVE)

describe('festiveOn', () => {
  it.each([
    ['30/11', on(2026, 11, 30, 23, 59), null],
    ['1/12', on(2026, 12, 1, 0, 0), 'christmas'],
    ['25/12 23:59', on(2026, 12, 25, 23, 59), 'christmas'],
    ['26/12 00:00', on(2026, 12, 26, 0, 0), 'newYear'],
    ['31/12 23:59', on(2026, 12, 31, 23, 59), 'newYear'],
    ['1/1 23:59', on(2027, 1, 1, 23, 59), 'newYear'],
    ['2/1 00:00', on(2027, 1, 2, 0, 0), null],
    ['1/6', on(2027, 6, 1, 0, 0), 'junina'],
    ['30/6', on(2027, 6, 30, 23, 59), 'junina'],
    ['1/7', on(2027, 7, 1, 0, 0), null],
    ['23/10', on(2027, 10, 23, 23, 59), null],
    ['24/10', on(2027, 10, 24, 0, 0), 'halloween'],
    ['31/10', on(2027, 10, 31, 23, 59), 'halloween'],
    ['1/11', on(2027, 11, 1, 0, 0), null]
  ])('%s', (_day, got, want) => expect(got).toBe(want))

  // [ano, sexta e terça de Carnaval, domingo de Páscoa], com a Páscoa mais tardia do século em 2038.
  it.each([
    [2026, [2, 13], [2, 17], [4, 5]],
    [2027, [2, 5], [2, 9], [3, 28]],
    [2028, [2, 25], [2, 29], [4, 16]],
    [2038, [3, 5], [3, 9], [4, 25]]
  ])('Carnaval e Páscoa de %i', (y, fri, tue, sun) => {
    expect(on(y, fri[0], fri[1] - 1, 23, 59)).toBeNull()
    expect(on(y, fri[0], fri[1], 0, 0)).toBe('carnival')
    expect(on(y, tue[0], tue[1], 23, 59)).toBe('carnival')
    expect(on(y, tue[0], tue[1] + 1, 0, 0)).toBeNull()
    expect(on(y, sun[0], sun[1] - 7, 23, 59)).toBeNull()
    expect(on(y, sun[0], sun[1] - 6, 0, 0)).toBe('easter')
    expect(on(y, sun[0], sun[1], 23, 59)).toBe('easter')
    expect(on(y, sun[0], sun[1] + 1, 0, 0)).toBeNull()
  })

  it('chave geral ou festa desligada: sem roupa', () => {
    const xmas = new Date(2026, 11, 25)
    expect(festiveOn(xmas, { ...DEFAULT_FESTIVE, enabled: false })).toBeNull()
    expect(festiveOn(xmas, { ...DEFAULT_FESTIVE, off: ['christmas'] })).toBeNull()
    expect(festiveOn(xmas, { ...DEFAULT_FESTIVE, off: ['halloween'] })).toBe('christmas')
  })
})

const withDates = (dates: FestivePrefs['dates']): FestivePrefs => ({ ...DEFAULT_FESTIVE, dates })

describe('datas editadas', () => {
  it('duas festas no mesmo dia: vale a que começou por último', () => {
    const p = withDates({ christmas: { start: '12-10', end: '12-31' } })
    expect(festiveOn(new Date(2026, 11, 9), p)).toBeNull()
    expect(festiveOn(new Date(2026, 11, 20), p)).toBe('christmas')
    expect(festiveOn(new Date(2026, 11, 28), p)).toBe('newYear')
    expect(festiveOn(new Date(2026, 11, 28), { ...p, off: ['newYear'] })).toBe('christmas')
  })
  it('mostra a vez atual ou a próxima', () => {
    const at = (kind: FestiveKind, y: number, m: number, d: number) => festiveWindow(kind, DEFAULT_FESTIVE, new Date(y, m - 1, d))
    expect(at('christmas', 2026, 12, 18)).toEqual({ start: '2026-12-01', end: '2026-12-25' })
    expect(at('christmas', 2026, 12, 26)).toEqual({ start: '2027-12-01', end: '2027-12-25' })
    expect(at('newYear', 2027, 1, 1)).toEqual({ start: '2026-12-26', end: '2027-01-01' })
  })
  it('o Carnaval editado em 2027 acompanha a Páscoa em 2028', () => {
    const span = spanFrom('carnival', '2027-02-01', '2027-02-10')!
    expect(span).toEqual({ start: -55, end: -46 })
    expect(festiveWindow('carnival', withDates({ carnival: span }), new Date(2028, 0, 10))).toEqual({ start: '2028-02-21', end: '2028-03-01' })
  })
  it('29/2 vira 1/3 fora do ano bissexto', () => {
    const p = withDates({ christmas: { start: '02-29', end: '02-29' } })
    expect(festiveWindow('christmas', p, new Date(2027, 0, 1))).toEqual({ start: '2027-03-01', end: '2027-03-01' })
  })
  it('festa fixa guarda só dia e mês, e pode virar o ano', () => {
    expect(spanFrom('newYear', '2026-12-28', '2027-01-03')).toEqual({ start: '12-28', end: '01-03' })
    expect(spanFrom('junina', '2027-06-01', '2027-07-30')).toEqual({ start: '06-01', end: '07-30' })
  })
  it.each<[string, FestiveKind, string, string]>([
    ['61 dias', 'junina', '2027-06-01', '2027-07-31'],
    ['só o começo mudou de época', 'christmas', '2027-01-05', '2026-12-25'],
    ['Páscoa com o fim antes do começo', 'easter', '2027-03-28', '2027-03-22'],
    ['campo vazio', 'easter', '', '2027-03-22']
  ])('não vale: %s', (_why, kind, start, end) => expect(spanFrom(kind, start, end)).toBeNull())
})

describe('parseFestive', () => {
  it('aceita o padrão e o arquivo sem `dates`', () => {
    expect(parseFestive(DEFAULT_FESTIVE)).toEqual(DEFAULT_FESTIVE)
    expect(parseFestive({ enabled: true, off: [] })).toEqual(DEFAULT_FESTIVE)
  })
  it('ignora só o que está quebrado', () => {
    const raw = {
      enabled: true,
      off: ['easter', 'easter', 'diwali', 3],
      dates: {
        christmas: { start: '12-05', end: '12-24', extra: 1 },
        halloween: { start: '13-01', end: '10-31' }, // mês que não existe
        junina: { start: '01-01', end: '12-31' }, // mais de 60 dias
        newYear: { start: -3, end: 0 }, // formato das festas móveis
        carnival: { start: -55, end: -46 },
        easter: { start: 0, end: -6 },
        diwali: { start: '11-01', end: '11-02' }
      }
    }
    expect(parseFestive(raw)).toEqual({
      enabled: true,
      off: ['easter'],
      dates: { christmas: { start: '12-05', end: '12-24' }, carnival: { start: -55, end: -46 } }
    })
  })
  it.each([[undefined], [null], [[]], [{}], [{ enabled: 1, off: [] }], [{ enabled: true }], [{ enabled: true, off: 'easter' }]])(
    'recusa %j',
    (raw) => expect(parseFestive(raw)).toBeNull()
  )
})

describe('pendingFestive: o rascunho vira a próxima preferência, ou null se não há o que gravar', () => {
  const base: FestivePrefs = { enabled: true, off: ['easter'], dates: { halloween: { start: '10-20', end: '10-31' } } }

  it('sem rascunho: nada', () => {
    expect(pendingFestive('christmas', undefined, base)).toBeNull()
  })
  it('rascunho inválido ou incompleto: nada', () => {
    expect(pendingFestive('christmas', { start: '2027-01-05', end: '2026-12-25' }, base)).toBeNull()
    expect(pendingFestive('christmas', { start: '', end: '2026-12-25' }, base)).toBeNull()
    expect(pendingFestive('christmas', { start: '2026-12-01', end: '2026-12-25' }, { ...base, dates: {} })).toBeNull()
  })
  it('rascunho igual ao que já vale: nada', () => {
    expect(pendingFestive('halloween', { start: '2027-10-20', end: '2027-10-31' }, base)).toBeNull()
  })
  it('só o ano mudou numa festa fixa: nada', () => {
    expect(pendingFestive('halloween', { start: '0202-10-20', end: '2031-10-31' }, base)).toBeNull()
  })
  it('data nova: grava a festa e preserva o resto', () => {
    expect(pendingFestive('christmas', { start: '2027-01-05', end: '2027-01-10' }, base)).toEqual({
      enabled: true,
      off: ['easter'],
      dates: { halloween: { start: '10-20', end: '10-31' }, christmas: { start: '01-05', end: '01-10' } }
    })
  })
  it('volta à mão para as datas padrão: tira a festa de dates', () => {
    expect(pendingFestive('halloween', { start: '2027-10-24', end: '2027-10-31' }, base)).toEqual({
      enabled: true,
      off: ['easter'],
      dates: {}
    })
  })
  it('festa móvel: guarda os dias a partir da Páscoa; as datas padrão de 2027 também voltam ao padrão', () => {
    expect(pendingFestive('carnival', { start: '2027-02-03', end: '2027-02-09' }, base)?.dates.carnival).toEqual({
      start: -53,
      end: -47
    })
    const moved = { ...base, dates: { ...base.dates, carnival: { start: -53, end: -47 } } }
    expect(pendingFestive('carnival', { start: '2027-02-05', end: '2027-02-09' }, moved)?.dates).toEqual(base.dates)
  })
  it('não mexe na preferência recebida', () => {
    const before = JSON.stringify(base)
    pendingFestive('christmas', { start: '2027-01-05', end: '2027-01-10' }, base)
    expect(JSON.stringify(base)).toBe(before)
  })
})
