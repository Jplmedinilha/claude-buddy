import { guardMissing } from '../../../shared/guard'
import type { SettingsView } from '../../../shared/prefs'

/** As páginas das configurações, na ordem do menu. */
export const PAGES = ['general', 'widget', 'buddies', 'festive', 'workday', 'account', 'security', 'updates'] as const
export type PageId = (typeof PAGES)[number]

/** `warn`: pede atenção (⚠). `new`: há versão para instalar ou baixar (um ponto). */
export type NavMark = 'warn' | 'new'

/**
 * As marcas do menu, para o aviso aparecer mesmo com outra página aberta. Segurança avisa quando falta o filtro numa
 * conta ou não há tipo marcado; filtro desligado foi escolha da pessoa e não avisa. Versões avisa quando há o que instalar
 * (modo automático, baixada) ou o que baixar (modo manual, encontrada).
 */
export function navMarks(view: Pick<SettingsView, 'guard' | 'guardAccounts' | 'updates'>): Partial<Record<PageId, NavMark>> {
  const marks: Partial<Record<PageId, NavMark>> = {}
  const { guard, updates } = view
  if (guardMissing(guard.enabled, view.guardAccounts).length > 0 || (guard.enabled && guard.kinds.length === 0)) {
    marks.security = 'warn'
  }
  const { status } = updates.state
  if (updates.manual ? status === 'available' : status === 'ready') marks.updates = 'new'
  return marks
}
