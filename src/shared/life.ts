/**
 * A vida dos bonecos fora do trabalho: videogame de manhã e cerveja à tarde, chapéu de festa na sexta, suor, festa no
 * reset da sessão, cochilo, alongamento e reação ao clique. Cada parte se liga e desliga na tela de configurações.
 */
import { isMinute, type Minute } from './workday'

export interface BuddyLife {
  /** Videogame antes de `beerAt`, cerveja depois. Desligado = cerveja o dia todo, como sempre foi. */
  games: boolean
  beerAt: Minute
  fridayHat: boolean
  /** Suor com o uso acima do alerta. */
  sweat: boolean
  /** Comemoração quando a sessão de 5 h reseta. */
  resetParty: boolean
  nap: boolean
  stretch: boolean
  /** Reação ao clique (só com o click-through desligado). */
  poke: boolean
}

export const DEFAULT_LIFE: BuddyLife = {
  games: true,
  beerAt: 780,
  fridayHat: true,
  sweat: true,
  resetParty: true,
  nap: true,
  stretch: true,
  poke: true
}

const LIFE_BOOLS = ['games', 'fridayHat', 'sweat', 'resetParty', 'nap', 'stretch', 'poke'] as const

/** As preferências vindas de fora, conferidas por inteiro. Qualquer coisa fora do esperado vira `null`. */
export function parseLife(raw: unknown): BuddyLife | null {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return null
  const o = raw as Record<string, unknown>
  if (!isMinute(o.beerAt) || !LIFE_BOOLS.every((k) => typeof o[k] === 'boolean')) return null
  const out = { beerAt: o.beerAt } as BuddyLife
  for (const k of LIFE_BOOLS) out[k] = o[k] as boolean
  return out
}

/** Já passou da hora da cerveja? Com o videogame desligado, é cerveja o dia todo. */
export const beerTime = (minute: Minute, life: BuddyLife): boolean => !life.games || minute >= life.beerAt

/**
 * O que um boneco parado desenha. O palco só pede `idle` (cadeira) e `perched` (beirada): antes de `beerAt` o desenho
 * troca pelo videogame. Qualquer outra animação passa direto.
 */
export function restAnim<T extends string>(name: T, minute: Minute, life: BuddyLife): T | 'gaming' | 'perchedGaming' {
  if (beerTime(minute, life)) return name
  if (name === 'idle') return 'gaming'
  if (name === 'perched') return 'perchedGaming'
  return name
}

/** Sexta-feira (no relógio local) com o chapéu ligado: todo mundo de chapéu de festa, o dia inteiro. */
export const partyDay = (day: number, life: BuddyLife): boolean => life.fridayHat && day === 5

/** Lanterna de cabeça de quem faz hora extra: depois das 19h e antes das 6h. */
export const headlampHour = (minute: Minute): boolean => minute >= 19 * 60 || minute < 6 * 60
