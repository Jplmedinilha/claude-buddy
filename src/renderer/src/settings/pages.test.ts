import { describe, expect, it } from 'vitest'
import type { GuardAccount, GuardPrefs } from '../../../shared/guard'
import type { SettingsView } from '../../../shared/prefs'
import type { UpdateStatus } from '../../../shared/update'
import { PAGES, navMarks } from './pages'

const guard = (over: Partial<GuardPrefs> = {}): GuardPrefs => ({
  enabled: true,
  kinds: ['cpf'],
  files: true,
  mode: 'context',
  redact: true,
  review: true,
  ...over
})
const ok: GuardAccount = { dir: 'a', label: 'a', installed: true }
const missing: GuardAccount = { dir: 'b', label: 'b', installed: false }
const updates = (status: UpdateStatus, manual = false): SettingsView['updates'] => ({
  packaged: true,
  manual,
  enabled: true,
  state: { status, version: status === 'idle' ? null : '1.0.0', error: null }
})
const view = (g: GuardPrefs, accounts: GuardAccount[], u = updates('idle')): Parameters<typeof navMarks>[0] => ({
  guard: g,
  guardAccounts: accounts,
  updates: u
})

describe('PAGES', () => {
  it('lista as oito páginas, sem repetir', () => {
    expect(PAGES).toEqual(['general', 'widget', 'buddies', 'festive', 'workday', 'account', 'security', 'updates'])
  })
})

describe('navMarks', () => {
  it('filtro em todas as contas, com tipos, e nenhuma versão nova: sem marca', () => {
    expect(navMarks(view(guard(), [ok, ok]))).toEqual({})
  })
  it('filtro ligado e uma conta sem ele: aviso em Segurança', () => {
    expect(navMarks(view(guard(), [ok, missing]))).toEqual({ security: 'warn' })
  })
  it('filtro ligado sem tipo nenhum: aviso em Segurança', () => {
    expect(navMarks(view(guard({ kinds: [] }), [ok]))).toEqual({ security: 'warn' })
  })
  it('filtro desligado pela pessoa: sem aviso, mesmo com conta sem ele e sem tipos', () => {
    expect(navMarks(view(guard({ enabled: false, kinds: [] }), [missing]))).toEqual({})
  })
  it('versão pronta para instalar (automático) ou para baixar (manual): marca em Versões', () => {
    expect(navMarks(view(guard(), [ok], updates('ready')))).toEqual({ updates: 'new' })
    expect(navMarks(view(guard(), [ok], updates('available', true)))).toEqual({ updates: 'new' })
  })
  it('nos outros estados e combinações, nada', () => {
    for (const s of ['idle', 'checking', 'downloading', 'error', 'available'] as const) {
      expect(navMarks(view(guard(), [ok], updates(s))).updates).toBeUndefined()
    }
    expect(navMarks(view(guard(), [ok], updates('ready', true))).updates).toBeUndefined()
    expect(navMarks(view(guard(), [ok], updates('available', true))).security).toBeUndefined()
  })
  it('os dois avisos juntos', () => {
    expect(navMarks(view(guard(), [missing], updates('ready')))).toEqual({ security: 'warn', updates: 'new' })
  })
})
