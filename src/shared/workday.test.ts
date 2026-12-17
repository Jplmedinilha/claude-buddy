import { describe, expect, it } from 'vitest'
import {
  beats,
  dayLabel,
  dayProgress,
  DEFAULT_WORKDAY,
  duration,
  formatMinute,
  inOvertimeWindow,
  milestones,
  nextMilestone,
  parseMinute,
  parseWorkday,
  showAt,
  trackOvertime,
  type Workday
} from './workday'

const W: Workday = { ...DEFAULT_WORKDAY, enabled: true }
/** Quarta-feira, 16/12/2026 (dia de trabalho), às `h:m:s`. */
const wed = (h: number, m = 0, s = 0): Date => new Date(2026, 11, 16, h, m, s)
/** Sábado, 19/12/2026. */
const sat = (h: number, m = 0): Date => new Date(2026, 11, 19, h, m)

describe('parseWorkday', () => {
  it('aceita o padrão e ordena os dias', () => {
    expect(parseWorkday(DEFAULT_WORKDAY)).toEqual(DEFAULT_WORKDAY)
    expect(parseWorkday({ ...W, days: [5, 1, 3] })?.days).toEqual([1, 3, 5])
  })
  it.each([
    ['saída antes da entrada', { ...W, start: 1020, end: 480 }],
    ['saída igual à entrada', { ...W, end: 480 }],
    ['almoço fora do expediente', { ...W, lunch: { enabled: true, start: 400, end: 460 } }],
    ['almoço que termina antes de começar', { ...W, lunch: { enabled: true, start: 780, end: 720 } }],
    ['almoço que encosta na saída', { ...W, lunch: { enabled: true, start: 900, end: 1020 } }],
    ['dias vazios', { ...W, days: [] }],
    ['dias repetidos', { ...W, days: [1, 1, 2] }],
    ['dia 7', { ...W, days: [7] }],
    ['minuto fora de 0–1439', { ...W, end: 1440 }],
    ['minuto quebrado', { ...W, start: 480.5 }],
    ['tipo errado', { ...W, enabled: 'sim' }],
    ['sem almoço', { ...W, lunch: undefined }],
    ['texto', 'expediente'],
    ['nulo', null]
  ])('recusa %s', (_why, raw) => {
    expect(parseWorkday(raw)).toBeNull()
  })
  it('com o almoço desligado, os horários dele não importam (e ficam guardados)', () => {
    const w = parseWorkday({ ...W, lunch: { enabled: false, start: 100, end: 50 } })
    expect(w?.lunch).toEqual({ enabled: false, start: 100, end: 50 })
  })
})

describe('minutos', () => {
  it('formata e lê HH:MM', () => {
    expect(formatMinute(480)).toBe('08:00')
    expect(formatMinute(1439)).toBe('23:59')
    expect(parseMinute('08:05')).toBe(485)
    expect(parseMinute('24:00')).toBeNull()
    expect(parseMinute('')).toBeNull()
  })
  it('duração: minutos ou horas', () => {
    expect(duration(45)).toBe('45 min')
    expect(duration(135)).toBe('2h15')
    expect(duration(60)).toBe('1h00')
  })
})

describe('dayProgress', () => {
  it.each([
    [wed(7, 59), 'before', 0],
    [wed(8, 0), 'work', 0],
    [wed(11, 59), 'work', 239 / 540],
    [wed(12, 0), 'lunch', 240 / 540],
    [wed(12, 59), 'lunch', 299 / 540],
    [wed(13, 0), 'work', 300 / 540],
    [wed(16, 59), 'work', 539 / 540],
    [wed(17, 0), 'done', 1],
    [wed(17, 29), 'done', 1],
    [wed(17, 30), 'after', 1]
  ] as const)('%s → %s', (now, phase, ratio) => {
    const p = dayProgress(now, W)
    expect(p.phase).toBe(phase)
    expect(p.ratio).toBeCloseTo(ratio)
  })
  it('desligado = off; dia fora de `days` = rest', () => {
    expect(dayProgress(wed(10), DEFAULT_WORKDAY).phase).toBe('off')
    expect(dayProgress(sat(10), W).phase).toBe('rest')
  })
  it('sem almoço, o meio-dia é trabalho', () => {
    expect(dayProgress(wed(12, 30), { ...W, lunch: { ...W.lunch, enabled: false } }).phase).toBe('work')
  })
})

describe('marcos', () => {
  const at = (w: Workday): string[] => milestones(w).map((m) => `${formatMinute(m.at)} ${m.level}`)

  it('lista padrão', () => {
    expect(at(W)).toEqual(['11:55 small', '12:00 medium', '16:00 small', '16:45 medium', '16:55 big', '17:00 finale'])
    expect(milestones(W).map((m) => m.ms)).toEqual([8_000, 15_000, 10_000, 20_000, 30_000, 60_000])
  })
  it('dia curto: marco antes da entrada some', () => {
    expect(at({ ...W, start: 960, end: 1000, lunch: { ...W.lunch, enabled: false } })).toEqual([
      '16:25 medium',
      '16:35 big',
      '16:40 finale'
    ])
  })
  it('dois marcos no mesmo minuto viram um só, o maior', () => {
    // Almoço às 16:00 = saída − 60: o médio (início do almoço) vence o pequeno.
    const w: Workday = { ...W, lunch: { enabled: true, start: 960, end: 990 } }
    expect(at(w).filter((s) => s.startsWith('16:00'))).toEqual(['16:00 medium'])
  })
  it('sem fogos nem comemoração, não há marcos', () => {
    expect(milestones({ ...W, fireworks: false, celebrate: false })).toEqual([])
    expect(milestones({ ...W, fireworks: false })).toHaveLength(6)
  })
  it('sem marcos no fim de semana', () => {
    expect(showAt(sat(17), W)).toBeNull()
  })
})

describe('showAt', () => {
  it('dispara no minuto; aos 89 s ainda sim, aos 91 s não', () => {
    expect(showAt(wed(17, 0, 0), W)?.level).toBe('finale')
    expect(showAt(wed(17, 1, 29), W)?.level).toBe('finale')
    expect(showAt(wed(17, 1, 31), W)).toBeNull()
    expect(showAt(wed(16, 56, 29), W)?.level).toBe('big')
    expect(showAt(wed(16, 59, 59), W)).toBeNull()
  })
  it('quem abre o app às 16:20 não vê show atrasado', () => {
    expect(showAt(wed(16, 20), W)).toBeNull()
  })
  it('o maior vence', () => {
    expect(beats('finale', 'big')).toBe(true)
    expect(beats('small', 'big')).toBe(false)
    expect(beats('medium', 'medium')).toBe(false)
    expect(beats('small', null)).toBe(true)
  })
})

describe('nextMilestone', () => {
  it('o próximo marco de hoje', () => {
    expect(nextMilestone(wed(16, 50), W)).toEqual({ at: wed(16, 55).getTime(), level: 'big' })
  })
  it('depois da saída, o primeiro do próximo dia de trabalho (pula o fim de semana)', () => {
    const fri = new Date(2026, 11, 18, 18)
    expect(nextMilestone(fri, W)).toEqual({ at: new Date(2026, 11, 21, 11, 55).getTime(), level: 'small' })
  })
  it('sem marcos, nada', () => {
    expect(nextMilestone(wed(10), { ...W, fireworks: false, celebrate: false })).toBeNull()
    expect(nextMilestone(wed(10), DEFAULT_WORKDAY)).toBeNull()
  })
})

describe('hora extra', () => {
  it('período: antes da entrada, depois de done e o dia todo fora de `days`', () => {
    expect(inOvertimeWindow(dayProgress(wed(7), W).phase, W)).toBe(true)
    expect(inOvertimeWindow(dayProgress(wed(10), W).phase, W)).toBe(false)
    expect(inOvertimeWindow(dayProgress(wed(17, 10), W).phase, W)).toBe(false)
    expect(inOvertimeWindow(dayProgress(wed(18), W).phase, W)).toBe(true)
    expect(inOvertimeWindow(dayProgress(sat(10), W).phase, W)).toBe(true)
    expect(inOvertimeWindow(dayProgress(sat(10), W).phase, { ...W, overtime: false })).toBe(false)
  })
  it('o contador conta da primeira atividade do período e zera ao sair dele ou virar o dia', () => {
    const first = wed(18).getTime()
    expect(trackOvertime(null, wed(18), true, false)).toBeNull()
    expect(trackOvertime(null, wed(18), true, true)).toBe(first)
    expect(trackOvertime(first, wed(19), true, false)).toBe(first)
    expect(trackOvertime(first, wed(10), false, true)).toBeNull()
    expect(trackOvertime(first, new Date(2026, 11, 17, 6), true, true)).toBe(new Date(2026, 11, 17, 6).getTime())
  })
})

describe('dayLabel', () => {
  it('trabalho, almoço chegando, almoço, hora de ir embora', () => {
    expect(dayLabel(wed(14, 45), W, null, false)).toEqual({ kind: 'left', minutes: 135, end: 1020 })
    expect(dayLabel(wed(11, 35), W, null, false)).toEqual({ kind: 'lunchIn', minutes: 25 })
    expect(dayLabel(wed(10, 59), W, null, false)).toMatchObject({ kind: 'left' })
    expect(dayLabel(wed(12, 30), W, null, false)).toEqual({ kind: 'lunch', until: 780 })
    expect(dayLabel(wed(17, 10), W, null, false)).toEqual({ kind: 'done' })
  })
  it('fora do horário só aparece com atividade', () => {
    expect(dayLabel(wed(18, 20), W, wed(17, 40).getTime(), false)).toBeNull()
    expect(dayLabel(wed(18, 20), W, wed(17, 40).getTime(), true)).toEqual({ kind: 'overtime', minutes: 40, weekend: false })
    expect(dayLabel(sat(12, 10), W, sat(10).getTime(), true)).toEqual({ kind: 'overtime', minutes: 130, weekend: true })
    expect(dayLabel(wed(18), { ...W, overtime: false }, wed(17, 40).getTime(), true)).toBeNull()
  })
  it('desligado, nunca', () => {
    expect(dayLabel(wed(10), DEFAULT_WORKDAY, null, true)).toBeNull()
  })
})
