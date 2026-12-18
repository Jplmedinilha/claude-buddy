import { describe, expect, it } from 'vitest'
import type { UsageSnapshot } from '../../shared/types'
import {
  elapsedFraction,
  FIVE_H,
  isHigh,
  meetingLabel,
  resetLabel,
  sessionNowLabel,
  STALE_AFTER_MS,
  usageDetail,
  usageNotice,
  workdayText,
  weekNowLabel,
  WEEK,
  withAccount
} from './format'

const at = (d: number, h: number, m = 0): number => new Date(2026, 11, d, h, m).getTime() // dez/2026, horário local

describe('elapsedFraction', () => {
  it('calcula quanto da janela já passou a partir do reset', () => {
    const resets = new Date(at(16, 18, 10)).toISOString()
    expect(elapsedFraction(resets, FIVE_H, at(16, 13, 32))).toBeCloseTo(22 / 300, 5)
  })
  it('fica entre 0 e 1 e devolve null para data inválida', () => {
    expect(elapsedFraction(new Date(at(16, 10)).toISOString(), FIVE_H, at(16, 12))).toBe(1)
    expect(elapsedFraction(new Date(at(17, 12)).toISOString(), FIVE_H, at(16, 12))).toBe(0)
    expect(elapsedFraction('não é data', FIVE_H, at(16, 12))).toBeNull()
  })
})

describe('resetLabel', () => {
  it('mostra só o horário quando reseta hoje', () => {
    expect(resetLabel(new Date(at(16, 18, 10)).toISOString(), at(16, 13))).toBe('Reseta às 18:10')
  })
  it('mostra o dia da semana quando reseta em outro dia', () => {
    // 21/12/2026 é uma segunda-feira
    expect(resetLabel(new Date(at(21, 15)).toISOString(), at(16, 13))).toBe('Reseta seg. 15:00')
  })
})

describe('legendas de "agora"', () => {
  it('sessão em minutos e depois em horas', () => {
    expect(sessionNowLabel(22 / 300)).toBe('Agora: 22 min de 5 h')
    expect(sessionNowLabel(130 / 300)).toBe('Agora: 2 h 10 min de 5 h')
  })
  it('semana em dias, de 1 a 7', () => {
    expect(weekNowLabel(0)).toBe('Agora: dia 1 de 7')
    expect(weekNowLabel(1.5 / 7)).toBe('Agora: dia 2 de 7')
    expect(weekNowLabel(1)).toBe('Agora: dia 7 de 7')
  })
})

describe('isHigh', () => {
  it('fica vermelho só acima de 80%', () => {
    expect(isHigh(80)).toBe(false)
    expect(isHigh(81)).toBe(true)
    expect(isHigh(75, 70)).toBe(true)
    expect(isHigh(85, 90)).toBe(false)
  })
  it('constantes das janelas', () => {
    expect(FIVE_H).toBe(5 * 3600_000)
    expect(WEEK).toBe(7 * 86_400_000)
  })
})

describe('usageNotice', () => {
  const now = at(16, 14, 40)
  const snap = (status: UsageSnapshot['status'], updatedAt: number | null): UsageSnapshot => ({
    status,
    updatedAt,
    fiveHour: updatedAt ? { utilization: 37, resetsAt: null } : null,
    sevenDay: null
  })

  it('tudo certo ou carregando: nada', () => {
    expect(usageNotice(snap('ok', now), now)).toBeNull()
    expect(usageNotice(snap('loading', null), now)).toBeNull()
  })

  it.each([
    ['no-token', 'Sem login do Claude Code', 'Entre no Claude Code para ver seu uso aqui.'],
    ['auth', 'Login expirado', 'Abra o Claude Code para renovar o login.'],
    ['error', 'Sem conexão com o Claude', 'Tentando de novo em instantes.']
  ] as const)('sem dados, %s ocupa o card', (status, title, text) => {
    expect(usageNotice(snap(status, null), now)).toEqual({ kind: 'replace', title, text })
  })

  it.each([
    ['no-token', 'Sem login · atualizado às 14:32'],
    ['auth', 'Login expirado · atualizado às 14:32']
  ] as const)('com dados, %s vira uma nota', (status, text) => {
    expect(usageNotice(snap(status, at(16, 14, 32)), now)).toEqual({ kind: 'note', text })
  })

  it('erro de rede ou pausa pedida só viram nota com números de mais de 10 min', () => {
    const t = now - STALE_AFTER_MS
    expect(STALE_AFTER_MS).toBe(10 * 60_000)
    expect(usageNotice(snap('error', t + 1), now)).toBeNull()
    expect(usageNotice(snap('limited', t + 1), now)).toBeNull()
    expect(usageNotice(snap('error', t), now)).toEqual({ kind: 'note', text: 'Desatualizado · atualizado às 14:30' })
  })

  it('erro com motivo: o motivo vai junto, nos dois idiomas', () => {
    const failure = 'ERR_TUNNEL_CONNECTION_FAILED / ERR_TIMED_OUT'
    expect(usageNotice({ ...snap('error', null), failure }, now)).toEqual({
      kind: 'replace',
      title: 'Sem conexão com o Claude',
      text: `Tentando de novo em instantes. (motivo: ${failure})`
    })
    expect(usageNotice({ ...snap('error', now - STALE_AFTER_MS), failure: 'HTTP 503' }, now, 'en')).toEqual({
      kind: 'note',
      text: 'Out of date · updated at 14:30 (reason: HTTP 503)'
    })
  })

  it('dados de outro dia mostram o dia da semana', () => {
    expect(usageNotice(snap('auth', at(15, 9, 5)), now)).toEqual({
      kind: 'note',
      text: `Login expirado · atualizado ${new Intl.DateTimeFormat('pt-BR', { weekday: 'short' }).format(new Date(at(15, 9)))} 09:05`
    })
  })
})

describe('usageDetail (tooltip do modo compacto)', () => {
  const now = Date.parse('2026-12-16T15:00:00')
  const resetsAt = '2026-12-16T18:09:00'
  it('nome, porcentagem e reset', () => {
    const reset = resetLabel(resetsAt, now)
    expect(usageDetail('Sessão atual', { utilization: 62.6, resetsAt }, now, 'Sem dados')).toBe(
      `Sessão atual: 63%, ${reset[0].toLowerCase()}${reset.slice(1)}`
    )
  })
  it('sem reset, só a porcentagem', () => {
    expect(usageDetail('Esta semana', { utilization: 16, resetsAt: null }, now, 'Sem dados')).toBe('Esta semana: 16%')
  })
  it('sem dados, mostra o motivo', () => {
    expect(usageDetail('Esta semana', null, now, 'Carregando…')).toBe('Esta semana: carregando…')
    expect(usageDetail('Esta semana', { utilization: null, resetsAt }, now, 'Sem dados')).toBe('Esta semana: sem dados')
  })
})

describe('meetingLabel', () => {
  it('diz se está em reunião e se a câmera está ligada', () => {
    expect(meetingLabel({ inMeeting: true, camera: false })).toBe('Em reunião no Teams')
    expect(meetingLabel({ inMeeting: true, camera: true })).toBe('Em reunião no Teams · câmera ligada')
  })
})

describe('withAccount', () => {
  it('junta o nome da conta ao texto só quando há conta', () => {
    expect(withAccount('Sessão atual: 40%', '.claude-my')).toBe('Sessão atual: 40% · conta .claude-my')
    expect(withAccount('Sessão atual: 40%', undefined)).toBe('Sessão atual: 40%')
  })
})

describe('em inglês', () => {
  it('reset, legendas de agora e conta', () => {
    expect(resetLabel(new Date(at(16, 18, 10)).toISOString(), at(16, 13), 'en')).toBe('Resets at 18:10')
    expect(resetLabel(new Date(at(21, 15)).toISOString(), at(16, 13), 'en')).toBe('Resets Mon 15:00')
    expect(sessionNowLabel(130 / 300, 'en')).toBe('Now: 2 h 10 min of 5 h')
    expect(weekNowLabel(0, 'en')).toBe('Now: day 1 of 7')
    expect(withAccount('Claude usage', 'work', 'en')).toBe('Claude usage · account work')
  })

  it('avisos e reunião', () => {
    const now = at(16, 14, 40)
    const snap: UsageSnapshot = { status: 'auth', updatedAt: null, fiveHour: null, sevenDay: null }
    expect(usageNotice(snap, now, 'en')).toEqual({ kind: 'replace', title: 'Login expired', text: 'Open Claude Code to renew the login.' })
    expect(meetingLabel({ inMeeting: true, camera: true }, 'en')).toBe('In a Teams meeting · camera on')
  })
})

describe('workdayText', () => {
  it('os textos da barra do expediente nos dois idiomas', () => {
    expect(workdayText({ kind: 'left', minutes: 135, end: 1020 })).toBe('faltam 2h15 · 17:00')
    expect(workdayText({ kind: 'left', minutes: 135, end: 1020 }, 'en')).toBe('2h15 left · 17:00')
    expect(workdayText({ kind: 'lunchIn', minutes: 25 })).toBe('almoço em 25 min')
    expect(workdayText({ kind: 'lunch', until: 780 }, 'en')).toBe('lunch until 13:00')
    expect(workdayText({ kind: 'done' })).toBe('hora de ir embora!')
    expect(workdayText({ kind: 'overtime', minutes: 80, weekend: false })).toBe('hora extra · 1h20')
    expect(workdayText({ kind: 'overtime', minutes: 130, weekend: true })).toBe('fim de semana · hora extra 2h10')
    expect(workdayText({ kind: 'overtime', minutes: 130, weekend: true }, 'en')).toBe('weekend · overtime 2h10')
  })
})
