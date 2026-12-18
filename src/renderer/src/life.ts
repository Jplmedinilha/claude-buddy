import { useEffect, useRef, useState } from 'react'
import type { FestiveKind } from '../../shared/festive'
import type { BuddyLife } from '../../shared/life'
import type { Mood } from '../../shared/mood'
import type { CrewMember } from '../../shared/types'
import type { ShowLevel } from '../../shared/workday'

/**
 * O que o widget passa para cada boneco desenhar a vida dele (veja \`sprites/paint.ts\`). Tudo calculado no \`App\` a partir
 * do relógio de 30 s: nenhum timer novo por boneco, exceto o do cochilo.
 */
export interface CrewVibe {
  /** Minuto do dia (com o deslocamento do debug): videogame ou cerveja. */
  minute: number
  life: BuddyLife
  /** Sexta-feira com o chapéu ligado. */
  party: boolean
  /** A festa da época: a roupa dos bonecos (no lugar do chapéu de festa). */
  costume: FestiveKind | null
  mood: Mood
  /** Slots cansados (hora extra com evento nos últimos 10 min). */
  tired: ReadonlySet<number>
  /** Lanterna (hora extra de noite). */
  headlamp: boolean
  /** Dá para clicar nos bonecos (reação ao clique ligada e click-through desligado). */
  clickable: boolean
}

/** Pedido de comemoração: \`n\` muda a cada pedido, para repetir o mesmo nível. */
export interface CelebrateRequest {
  level: ShowLevel
  ms: number
  n: number
}

/** Pedido do debug para um boneco (dormir ou alongar agora). */
export interface SlotRequest {
  slot: number
  n: number
}

/** Parado na cadeira por tanto tempo sem evento, ele cochila. */
export const NAP_MS = 10 * 60_000

/**
 * O cochilo de cada boneco: um \`setTimeout\` de 10 min armado quando ele fica parado e cancelado quando o estado muda (o
 * estado do main só muda com evento). Quem acorda com um evento leva um susto (\`startles\`: um pulinho).
 */
export function useNaps(crew: readonly CrewMember[] | null, enabled: boolean, napNow: SlotRequest | null, party: CelebrateRequest | null) {
  const [asleep, setAsleep] = useState<ReadonlySet<number>>(new Set())
  const [startles, setStartles] = useState<Readonly<Record<number, number>>>({})
  const seen = useRef(new Map<number, { state: string; timer?: ReturnType<typeof setTimeout> }>())

  const sleep = (slot: number, on: boolean): void =>
    setAsleep((s) => {
      if (s.has(slot) === on) return s
      const next = new Set(s)
      if (on) next.add(slot)
      else next.delete(slot)
      return next
    })

  const asleepRef = useRef(asleep)
  asleepRef.current = asleep

  /** Acorda com susto (evento, clique). */
  const wake = (slot: number): void => {
    if (!asleepRef.current.has(slot)) return
    sleep(slot, false)
    setStartles((st) => ({ ...st, [slot]: (st[slot] ?? 0) + 1 }))
  }

  useEffect(() => {
    const map = seen.current
    const list = crew ?? []
    for (const { slot, state } of list) {
      const prev = map.get(slot)
      if (prev && prev.state === state && (prev.timer !== undefined || state !== 'idle' || !enabled)) continue
      clearTimeout(prev?.timer)
      if (prev && prev.state !== state) wake(slot)
      const timer = state === 'idle' && enabled ? setTimeout(() => sleep(slot, true), NAP_MS) : undefined
      map.set(slot, { state, timer })
    }
    for (const [slot, v] of [...map]) {
      if (list.some((m) => m.slot === slot) && enabled) continue
      if (!list.some((m) => m.slot === slot)) map.delete(slot)
      else map.set(slot, { state: v.state })
      clearTimeout(v.timer)
      sleep(slot, false)
    }
  }, [crew, enabled])

  // Painel de debug: dorme agora.
  useEffect(() => {
    if (napNow && enabled) sleep(napNow.slot, true)
  }, [napNow, enabled])

  // Uma comemoração acorda todo mundo (e eles comemoram).
  useEffect(() => {
    if (party) setAsleep((s) => (s.size === 0 ? s : new Set()))
  }, [party])

  useEffect(
    () => () => {
      for (const v of seen.current.values()) clearTimeout(v.timer)
    },
    []
  )

  return { asleep, startles, wake }
}
