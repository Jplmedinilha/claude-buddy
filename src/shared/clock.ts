/**
 * O relógio do expediente: o horário de verdade, ou o acelerado do \`dev:mock\`, mais os deslocamentos do painel de debug
 * ("forçar horário" e "forçar dia da semana"). Puro: o horário real chega de fora.
 */

/** O relógio acelerado do \`dev:mock\`: em \`realStart\`, o relógio marca \`virtualStart\`, e anda \`speed\` vezes mais rápido. */
export interface FastClock {
  realStart: number
  virtualStart: number
  speed: number
}

export interface ClockOptions {
  fast?: FastClock
  /** "Forçar horário": somado ao horário (ms). */
  offsetMs: number
  /** "Forçar dia da semana" (0 = domingo), ou \`null\`. */
  weekday: number | null
}

export const REAL_CLOCK: ClockOptions = { offsetMs: 0, weekday: null }

/** O horário do expediente (ms) quando o relógio de verdade marca \`real\`. */
export function clockTime(real: number, o: ClockOptions): number {
  const base = o.fast ? o.fast.virtualStart + (real - o.fast.realStart) * o.fast.speed : real
  const d = new Date(base + o.offsetMs)
  if (o.weekday === null) return d.getTime()
  const add = (o.weekday - d.getDay() + 7) % 7
  // Pela data, não por 24 h: o horário de verão não desloca a hora.
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + add, d.getHours(), d.getMinutes(), d.getSeconds(), d.getMilliseconds()).getTime()
}

/** Quanto tempo de verdade falta até o relógio do expediente marcar \`at\` (nunca negativo). */
export function realDelay(at: number, real: number, o: ClockOptions): number {
  return Math.max(0, (at - clockTime(real, o)) / (o.fast?.speed ?? 1))
}
