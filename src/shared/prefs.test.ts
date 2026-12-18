import { describe, expect, it } from 'vitest'
import { DEFAULT_LIFE } from './life'
import { DEFAULT_WORKDAY } from './workday'
import { BUDDY_LIMIT, clampBuddies, DEFAULT_MAX_BUDDIES, isSettingsAction, modeFlags, modeOf, parseSetting } from './prefs'

describe('parseSetting', () => {
  it.each([
    [{ key: 'lang', value: 'en' }],
    [{ key: 'theme', value: 'light' }],
    [{ key: 'mode', value: 'taskbar' }],
    [{ key: 'opacity', value: 0.8 }],
    [{ key: 'alertAt', value: 90 }],
    [{ key: 'maxBuddies', value: 6 }],
    [{ key: 'account', value: 'C:/Users/x/.claude' }],
    [{ key: 'taskbarDisplay', value: 2779098405 }],
    [{ key: 'clickThrough', value: false }],
    [{ key: 'integration', value: true }],
    [{ key: 'workday', value: DEFAULT_WORKDAY }],
    [{ key: 'life', value: DEFAULT_LIFE }],
    [{ key: 'festive', value: { enabled: false, off: ['easter'], dates: { christmas: { start: '12-05', end: '12-24' } } } }],
    [{ key: 'guard', value: { enabled: true, kinds: ['cpf', 'email', 'health'], files: false, mode: 'strict', redact: false, review: true } }]
  ])('aceita %j', (raw) => {
    expect(parseSetting(raw)).toEqual(raw)
  })

  it.each([
    [null],
    ['lang'],
    [{ key: 'lang', value: 'fr' }],
    [{ key: 'theme', value: 'blue' }],
    [{ key: 'opacity', value: 0.5 }],
    [{ key: 'alertAt', value: 85 }],
    [{ key: 'maxBuddies', value: 0 }],
    [{ key: 'maxBuddies', value: BUDDY_LIMIT + 1 }],
    [{ key: 'maxBuddies', value: 2.5 }],
    [{ key: 'account', value: '' }],
    [{ key: 'taskbarDisplay', value: '1' }],
    [{ key: 'taskbarDisplay', value: 1.5 }],
    [{ key: 'workday', value: { ...DEFAULT_WORKDAY, start: 1020, end: 480 } }],
    [{ key: 'workday', value: { ...DEFAULT_WORKDAY, lunch: { enabled: true, start: 300, end: 360 } } }],
    [{ key: 'life', value: { ...DEFAULT_LIFE, beerAt: -1 } }],
    [{ key: 'festive', value: true }],
    [{ key: 'festive', value: { enabled: 1, off: [] } }],
    [{ key: 'guard', value: true }],
    [{ key: 'guard', value: { enabled: 1, kinds: [] } }],
    [{ key: 'guard', value: { enabled: true, kinds: [], mode: 'paranoico' } }],
    [{ key: 'locked', value: 'yes' }],
    [{ key: 'taskbarRight', value: 10 }],
    [{ key: '__proto__', value: true }]
  ])('recusa %j (o renderer não é confiável)', (raw) => {
    expect(parseSetting(raw)).toBeNull()
  })
})

it('clampBuddies: o que vier do arquivo fica entre 1 e o limite, e lixo vira o padrão', () => {
  expect(clampBuddies(4)).toBe(4)
  expect(clampBuddies(0)).toBe(1)
  expect(clampBuddies(99)).toBe(BUDDY_LIMIT)
  expect(clampBuddies(3.6)).toBe(4)
  expect(clampBuddies('5')).toBe(DEFAULT_MAX_BUDDIES)
  expect(clampBuddies(undefined)).toBe(DEFAULT_MAX_BUDDIES)
  expect(clampBuddies(Number.NaN)).toBe(DEFAULT_MAX_BUDDIES)
})

describe('modo do widget', () => {
  it('a barra de tarefas vence; o compacto fica guardado para quando ela sair', () => {
    expect(modeOf({ compact: true, taskbar: true })).toBe('taskbar')
    expect(modeOf({ compact: true, taskbar: false })).toBe('compact')
    expect(modeOf({ compact: false, taskbar: false })).toBe('normal')
    expect(modeFlags('taskbar', true)).toEqual({ compact: true, taskbar: true })
    expect(modeFlags('normal', true)).toEqual({ compact: false, taskbar: false })
    expect(modeFlags('compact', false)).toEqual({ compact: true, taskbar: false })
  })
})

it('isSettingsAction só aceita as ações conhecidas', () => {
  expect(isSettingsAction('addAccount')).toBe(true)
  expect(isSettingsAction('quit')).toBe(false)
  expect(isSettingsAction(undefined)).toBe(false)
})
