import { describe, expect, it } from 'vitest'
import { cardFor, winFor, type Rect } from '../../shared/layout'
import { BUDDY_STATES, type BuddyState, type CrewMember } from '../../shared/types'
import {
  bodySpan,
  BODY_HALF,
  goalKey,
  goalSpan,
  overlaps,
  reservedSpan,
  SCENE_GAP,
  SCENE_KINDS,
  Stage,
  STRETCH_AFTER_MS,
  WORKER_CHEER_MS,
  type SceneKind
} from './stage'
import { SHOW_MS } from '../../shared/workday'
import { STRETCH_MS } from './sprites/stretching'
import { placesFor } from './world'

const U = 3
const NORMAL = cardFor(false)
const COMPACT = cardFor(true)

/** Sorteio com semente (mulberry32): o mesmo teste sempre faz as mesmas escolhas. */
function seeded(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const crew = (...states: (BuddyState | null)[]): CrewMember[] =>
  states.flatMap((state, slot) => (state === null ? [] : [{ slot, state }]))

function stageWith(card: Rect, states: (BuddyState | null)[], rng: () => number = () => 0): Stage {
  const s = new Stage({ unit: U, rng })
  s.setCard(card, 0)
  s.setCrew(crew(...states), 0)
  return s
}

const goalOf = (s: Stage, slot: number) => s.cast().find((c) => c.slot === slot)!.goal

/** Todo mundo chega onde devia (o loop de desenho avisaria). */
const arriveAll = (s: Stage, now: number): void => {
  for (const c of s.cast()) s.arrived(c.slot, goalKey(c.goal), now)
}

/**
 * Ninguém em cima de ninguém: o corpo de um nunca encosta em nada do outro (corpo, bancada, placa...). Numa cena a
 * dois, os dois chegam perto de propósito, mas os corpos continuam sem se encostar. E nada para no canto da webcam.
 */
function expectApart(s: Stage, card: Rect, max = 3): void {
  const cast = s.cast().filter((c) => !c.leaving)
  const scene = s.current
  for (const a of cast) {
    const span = goalSpan(a.goal, U)
    expect(overlaps(span, reservedSpan(card)), `slot ${a.slot} na webcam: ${JSON.stringify(a.goal)}`).toBe(false)
    expect(a.goal.spot.x - BODY_HALF * U).toBeGreaterThanOrEqual(0)
    expect(a.goal.spot.x + BODY_HALF * U).toBeLessThanOrEqual(winFor(max).w)
    for (const b of cast) {
      if (a === b) continue
      const pair = !!scene && scene.actors.includes(a.slot) && scene.actors.includes(b.slot)
      const other = pair ? bodySpan(b.goal.spot, U) : goalSpan(b.goal, U)
      expect(overlaps(bodySpan(a.goal.spot, U), other), `${a.slot} ${JSON.stringify(a.goal)} × ${b.slot} ${JSON.stringify(b.goal)}`).toBe(
        false
      )
    }
  }
}

describe('um boneco só', () => {
  it('parado começa na cadeira; trabalhando, no ponto de trabalho perto dela', () => {
    const s = stageWith(NORMAL, ['idle'])
    expect(goalOf(s, 0)).toEqual({ spot: placesFor(NORMAL).rest.chair, anim: 'idle', flip: false, sync: false })
    s.setCrew(crew('typing'), 1)
    expect(goalOf(s, 0)).toEqual({ spot: placesFor(NORMAL).work[0], anim: 'typing', flip: false, sync: false })
  })

  it.each([
    ['normal', NORMAL],
    ['compacto', COMPACT]
  ])('%s: de vez em quando anda (parado, entre a cadeira e a beirada do card), mas nunca faz cena', (_, card) => {
    const s = stageWith(card, ['idle'], seeded(11))
    const places = new Set<string>()
    for (let t = 0; t < 600_000; t += 1_000) {
      s.tick(t)
      arriveAll(s, t)
      expect(s.current).toBeNull()
      places.add(goalKey(goalOf(s, 0)))
      expectApart(s, card)
    }
    expect(places).toEqual(new Set([goalKey(goalOf(stageWith(card, ['idle']), 0)), `card:${placesFor(card).rest.perch.x}:perched:0`]))
  })

  it('trabalhando, de vez em quando muda de ponto de trabalho', () => {
    const s = stageWith(NORMAL, ['typing'], seeded(4))
    const spots = new Set<number>()
    for (let t = 0; t < 600_000; t += 1_000) {
      s.tick(t)
      spots.add(goalOf(s, 0).spot.x)
    }
    expect(spots.size).toBeGreaterThan(1)
  })

  it('com movimento reduzido, fica parado', () => {
    const s = stageWith(NORMAL, ['idle'], seeded(11))
    s.setMotion(false, 0)
    for (let t = 0; t < 600_000; t += 1_000) expect(s.tick(t)).toBe(false)
    expect(goalOf(s, 0).spot).toEqual(placesFor(NORMAL).rest.chair)
  })
})

describe.each([
  ['normal', NORMAL],
  ['compacto', COMPACT],
  ['normal com o expediente', cardFor(false, true)],
  ['compacto com o expediente', cardFor(true, true)]
])('card %s', (_mode, card) => {
  it(`há lugar de trabalho e de descanso para 3`, () => {
    const p = placesFor(card)
    expect(p.work.length).toBeGreaterThanOrEqual(3)
    expect(p.restIds).toHaveLength(3)
  })

  it('cada um no seu lugar, em qualquer combinação de estados', () => {
    const options: (BuddyState | null)[] = [null, 'idle', 'typing', 'hammering', 'dizzy', 'thinking', 'waving']
    for (const a of options) for (const b of options) for (const c of options) {
      const states = [a ?? 'idle', b, c]
      const s = stageWith(card, states)
      expectApart(s, card)
      const spots = s.cast().map((m) => `${m.goal.spot.floor}:${m.goal.spot.x}`)
      expect(new Set(spots).size).toBe(spots.length)
    }
  })

  it('quem troca de ferramenta continua no mesmo ponto; quem termina volta para a mesma cadeira', () => {
    const s = stageWith(card, ['idle', 'idle'])
    const home = goalOf(s, 1).spot
    s.setCrew(crew('typing', 'reading'), 1)
    const desk = goalOf(s, 1).spot
    s.setCrew(crew('hammering', 'searching'), 2)
    expect(goalOf(s, 1).spot).toEqual(desk)
    s.setCrew(crew('hammering', 'idle'), 3)
    if (!s.current) expect(goalOf(s, 1).spot).toEqual(home)
  })

  // 40 sequências de 4 min cada: com a suíte inteira rodando junto, passa de 5 s.
  it('nunca um em cima do outro, em qualquer sequência (sorteio com semente)', { timeout: 30_000 }, () => {
    const kinds = new Set<SceneKind>()
    // Sementes suficientes para todas as cenas acontecerem (cada estado novo muda as sequências sorteadas).
    for (let seed = 1; seed <= 40; seed++) {
      const pick = seeded(seed * 7919)
      const s = new Stage({ unit: U, rng: seeded(seed) })
      s.setCard(card, 0)
      const states: (BuddyState | null)[] = ['idle', null, null]
      s.setCrew(crew(...states), 0)
      for (let now = 500; now < 240_000; now += 500) {
        if (pick() < 0.12) {
          const slot = Math.floor(pick() * 3)
          states[slot] = states[slot] !== null && pick() < 0.25 ? null : BUDDY_STATES[Math.floor(pick() * BUDDY_STATES.length)]
          if (!states.some((st) => st !== null)) states[0] = 'idle'
          s.setCrew(crew(...states), now)
        }
        if (pick() < 0.004) s.celebrate((['small', 'medium', 'big', 'finale'] as const)[Math.floor(pick() * 4)], now)
        if (pick() < 0.01) s.stretchNow(Math.floor(pick() * 3), now)
        if (pick() < 0.7) arriveAll(s, now)
        s.tick(now)
        if (s.current) kinds.add(s.current.kind)
        expectApart(s, card)
      }
    }
    expect([...kinds].sort()).toEqual([...SCENE_KINDS].sort())
  })
})

describe('cenas', () => {
  it('ajudar: vai até o lado de quem digita, virado para ele; acaba quando ele para de digitar', () => {
    const s = stageWith(NORMAL, ['typing', 'idle'])
    const desk = goalOf(s, 0)
    expect(s.play('help', 1)).toBe(true)
    expect(s.current).toEqual({ kind: 'help', actors: [0, 1] })
    expect(goalOf(s, 0)).toEqual(desk)
    const helper = goalOf(s, 1)
    expect(helper.anim).toBe('helping')
    expect(Math.abs(helper.spot.x - desk.spot.x)).toBe(SCENE_GAP.help * U)
    expect(helper.flip).toBe(helper.spot.x > desk.spot.x)
    s.setCrew(crew('reading', 'idle'), 2)
    expect(s.current).toBeNull()
    expect(goalOf(s, 1).anim).toBe('idle')
  })

  it('quem ajuda volta a trabalhar na hora se a sessão dele começar', () => {
    const s = stageWith(NORMAL, ['typing', 'idle'])
    s.play('help', 1)
    s.setCrew(crew('typing', 'thinking'), 2)
    expect(s.current).toBeNull()
    expect(goalOf(s, 1).anim).toBe('thinking')
    expectApart(s, NORMAL)
  })

  it('segurar a bancada: sempre do lado direito de quem martela, virado para a esquerda', () => {
    const s = stageWith(NORMAL, ['hammering', 'idle'])
    const desk = goalOf(s, 0).spot
    expect(s.play('hold', 1)).toBe(true)
    expect(goalOf(s, 1)).toMatchObject({ anim: 'holding', flip: true, spot: { x: desk.x + SCENE_GAP.hold * U, floor: desk.floor } })
  })

  it('tapinha: quando alguém fica tonto, um parado vem na hora', () => {
    const s = stageWith(NORMAL, ['typing', 'idle'])
    s.setCrew(crew('dizzy', 'idle'), 1)
    expect(s.current).toEqual({ kind: 'pat', actors: [0, 1] })
    expect(goalOf(s, 1).anim).toBe('patting')
  })

  it('toca-aqui: quem terminou fica onde trabalhava e o outro vem até ele; os dois batem juntos', () => {
    const s = stageWith(NORMAL, ['typing', 'idle'])
    const desk = goalOf(s, 0).spot
    s.setCrew(crew('idle', 'idle'), 1)
    expect(s.current?.kind).toBe('highFive')
    const [a, b] = [goalOf(s, 0), goalOf(s, 1)]
    expect(a).toMatchObject({ spot: desk, anim: 'highFive', sync: true })
    expect(b).toMatchObject({ anim: 'highFive', sync: true })
    expect(Math.abs(b.spot.x - a.spot.x)).toBe(SCENE_GAP.highFive * U)
    expect(a.flip).not.toBe(b.flip)
  })

  it('a cena só conta o tempo depois que os dois chegam, e aí cada um volta para o seu lugar', () => {
    const s = stageWith(NORMAL, ['typing', 'idle'])
    s.setCrew(crew('idle', 'idle'), 1)
    expect(s.tick(10_000)).toBe(false)
    arriveAll(s, 10_000)
    expect(s.tick(12_999)).toBe(false)
    expect(s.tick(13_000)).toBe(true)
    expect(s.current).toBeNull()
    expect(s.cast().map((c) => c.goal.anim).sort()).toEqual(['idle', 'idle'])
  })

  it('brinde: dois parados se encontram de frente, a mesma distância do ponto de encontro', () => {
    const s = stageWith(NORMAL, ['idle', 'idle'])
    expect(s.play('toast', 1)).toBe(true)
    const [a, b] = [goalOf(s, 0), goalOf(s, 1)].sort((x, y) => x.spot.x - y.spot.x)
    expect(b.spot.x - a.spot.x).toBe(SCENE_GAP.toast * U)
    expect([a.flip, b.flip]).toEqual([false, true])
    expect(a.anim).toBe('toasting')
    // Só os dois: brindam na frente do cooler, entre as cadeiras.
    expect(a.spot.floor).toBe('ground')
  })

  it('começa sozinha de tempos em tempos', () => {
    const s = stageWith(NORMAL, ['typing', 'idle'])
    let t = 0
    while (!s.current && t < 120_000) s.tick((t += 500))
    expect(s.current).not.toBeNull()
  })

  it('sem quem fazer a cena, o debug não inventa', () => {
    expect(stageWith(NORMAL, ['reading', 'idle']).play('help', 1)).toBe(false)
    expect(stageWith(NORMAL, ['typing']).play('help', 1)).toBe(false)
  })

  it('com movimento reduzido, nada de cenas nem trocas de lugar', () => {
    const s = stageWith(NORMAL, ['typing', 'idle', 'idle'])
    s.setMotion(false, 0)
    for (let t = 0; t < 600_000; t += 1_000) s.tick(t)
    s.setCrew(crew('dizzy', 'idle', 'idle'), 600_000)
    expect(s.current).toBeNull()
  })

  it.each(SCENE_KINDS)('%s: os corpos não se encostam na distância da cena', (kind) => {
    expect(SCENE_GAP[kind]).toBeGreaterThan(2 * BODY_HALF)
  })
})

describe('troca de lugar', () => {
  it('de tempos em tempos alguém muda de lugar, sem ninguém se encostar', () => {
    const s = stageWith(NORMAL, ['idle', 'idle', 'idle'], seeded(3))
    const before = s.cast().map((c) => goalKey(c.goal))
    let t = 0
    let moved = false
    while (!moved && t < 300_000) {
      s.tick((t += 1_000))
      arriveAll(s, t)
      if (!s.current) moved = s.cast().some((c, i) => goalKey(c.goal) !== before[i])
      expectApart(s, NORMAL)
    }
    expect(moved).toBe(true)
  })

  it('pelo debug, troca na hora', () => {
    const s = stageWith(NORMAL, ['idle', 'idle'], seeded(5))
    const before = s.cast().map((c) => goalKey(c.goal)).join()
    expect(s.play('shuffle', 1)).toBe(true)
    expect(s.cast().map((c) => goalKey(c.goal)).join()).not.toBe(before)
  })
})

describe('chegar e ir embora', () => {
  it('quem já estava ao abrir aparece no lugar; quem chega depois vem andando de fora', () => {
    const s = stageWith(NORMAL, ['idle', 'typing'])
    expect(s.cast().map((c) => c.enter)).toEqual([false, false])
    s.setCrew(crew('idle', 'typing', 'reading'), 1)
    expect(s.cast()[2].enter).toBe(true)
    arriveAll(s, 2)
    expect(s.cast()[2].enter).toBe(false)
  })

  it('quem sai vai andando até a saída e some; a segunda cadeira some junto', () => {
    const s = stageWith(NORMAL, ['idle', 'idle'])
    expect(s.chairs().includes('chair2')).toBe(true)
    s.setCrew(crew('idle'), 1)
    const gone = s.cast()[1]
    expect(gone).toMatchObject({ slot: 1, leaving: true, goal: { spot: placesFor(NORMAL).exit } })
    expect(s.chairs().includes('chair2')).toBe(true)
    s.arrived(1, goalKey(gone.goal), 2)
    expect(s.cast().map((c) => c.slot)).toEqual([0])
    expect(s.chairs().includes('chair2')).toBe(false)
    // Sozinho de novo: volta para a cadeira de sempre.
    expect(goalOf(s, 0).spot).toEqual(placesFor(NORMAL).rest.chair)
  })

  it('trocar o card muda os lugares na hora (o boneco não fica flutuando na altura antiga)', () => {
    const s = stageWith(NORMAL, ['typing', 'idle', 'idle'])
    s.setCard(COMPACT, 1)
    const p = placesFor(COMPACT)
    for (const c of s.cast()) {
      const all = [...p.work, ...Object.values(p.rest)]
      expect(all).toContainEqual(c.goal.spot)
    }
    expectApart(s, COMPACT)
  })
})

describe('mais de 3 bonecos', () => {
  for (const max of [4, 5, 6]) {
    for (const [name, card] of [
      ['normal', NORMAL],
      ['compacto', COMPACT],
      ['normal com o expediente', cardFor(false, true)]
    ] as const) {
      it(`${max} bonecos, card ${name}: todos parados ou todos trabalhando, cada um no seu lugar`, () => {
        const idle = new Stage({ unit: U })
        idle.setCard(card, 0, max)
        idle.setCrew(crew(...Array<BuddyState>(max).fill('idle')), 0)
        expectApart(idle, card, max)
        // Ninguém sentado no ar: cada cadeira ocupada aparece.
        const chairs = idle.chairs()
        for (const c of idle.cast()) if (c.goal.anim === 'idle') expect(chairs.map((id) => idle.where.rest[id])).toContainEqual(c.goal.spot)
        const busy = new Stage({ unit: U })
        busy.setCard(card, 0, max)
        busy.setCrew(crew(...Array<BuddyState>(max).fill('typing')), 0)
        expectApart(busy, card, max)
      })

      it(`${max} bonecos, card ${name}: nunca um em cima do outro (sorteio com semente)`, () => {
        for (let seed = 1; seed <= 8; seed++) {
          const pick = seeded(seed * 104729)
          const s = new Stage({ unit: U, rng: seeded(seed) })
          s.setCard(card, 0, max)
          const states: (BuddyState | null)[] = Array(max).fill(null)
          states[0] = 'idle'
          s.setCrew(crew(...states), 0)
          for (let now = 500; now < 120_000; now += 500) {
            if (pick() < 0.15) {
              const slot = Math.floor(pick() * max)
              states[slot] = states[slot] !== null && pick() < 0.2 ? null : BUDDY_STATES[Math.floor(pick() * BUDDY_STATES.length)]
              if (!states.some((st) => st !== null)) states[0] = 'idle'
              s.setCrew(crew(...states), now)
            }
            if (pick() < 0.004) s.celebrate((['small', 'medium', 'big', 'finale'] as const)[Math.floor(pick() * 4)], now)
            if (pick() < 0.01) s.stretchNow(Math.floor(pick() * max), now)
            if (pick() < 0.7) arriveAll(s, now)
            s.tick(now)
            expectApart(s, card, max)
          }
        }
      })
    }
  }

  it('com o máximo de sempre (3), nada muda: sem cadeiras extras e a janela de 600', () => {
    expect(placesFor(NORMAL, 3).restIds).toEqual(['chair', 'chair2', 'perch'])
    expect(placesFor(COMPACT, 3).restIds).toEqual(['chair', 'chair2', 'perch'])
    expect(winFor(3).w).toBe(600)
    expect(placesFor(NORMAL, 6).restIds).toHaveLength(6)
  })

  it('baixar o máximo devolve os lugares de sempre', () => {
    const s = new Stage({ unit: U })
    s.setCard(NORMAL, 0, 6)
    s.setCrew(crew('idle', 'idle', 'idle'), 0)
    s.setCard(NORMAL, 1, 3)
    expect(s.where.restIds).toEqual(['chair', 'chair2', 'perch'])
    expectApart(s, NORMAL)
  })
})

describe('comemoração', () => {
  const anims = (s: Stage): string[] => s.cast().map((c) => c.goal.anim)

  it('quem comemora: parado o show inteiro, na cadeira ou na beirada, cada um onde está e todos juntos', () => {
    const s = stageWith(NORMAL, ['idle', 'idle', 'idle'])
    const before = s.cast().map((c) => c.goal.spot)
    expect(s.celebrate('small', 0)).toBe(true)
    const cast = s.cast()
    expect(cast.map((c) => c.goal.spot)).toEqual(before)
    expect(cast.every((c) => c.goal.sync)).toBe(true)
    expect(new Set(anims(s))).toEqual(new Set(['cheering', 'perchedCheering']))
    s.tick(SHOW_MS.small - 1)
    expect(anims(s).every((a) => a !== 'idle' && a !== 'perched')).toBe(true)
    s.tick(SHOW_MS.small)
    expect(s.celebrating).toBeNull()
    expect(anims(s).sort()).toEqual(['idle', 'idle', 'perched'])
  })

  it('trabalhando: só os 3 primeiros segundos dos shows menores; no finale, o show inteiro', () => {
    const s = stageWith(NORMAL, ['typing'])
    s.celebrate('big', 0)
    expect(anims(s)).toEqual(['cheering'])
    expect(s.tick(WORKER_CHEER_MS)).toBe(true)
    expect(anims(s)).toEqual(['typing'])
    s.tick(SHOW_MS.big)
    s.celebrate('finale', SHOW_MS.big + 1)
    s.tick(SHOW_MS.big + 1 + WORKER_CHEER_MS + 10_000)
    expect(anims(s)).toEqual(['cheering'])
  })

  it('com o aviso ou tonto, nunca; quem está saindo, também não', () => {
    const s = stageWith(NORMAL, ['waving', 'dizzy', 'idle'])
    s.setCrew(crew('waving', 'dizzy'), 1)
    s.celebrate('finale', 2)
    const cast = s.cast()
    expect(cast.find((c) => c.slot === 0)!.goal.anim).toBe('waving')
    expect(cast.find((c) => c.slot === 1)!.goal.anim).not.toBe('cheering')
    expect(cast.find((c) => c.slot === 2)!.goal.anim).toBe('walk')
  })

  it('quem muda de estado no meio do show segue a tabela com o estado novo', () => {
    const s = stageWith(NORMAL, ['idle'])
    s.celebrate('medium', 0)
    s.setCrew(crew('waving'), 1_000)
    expect(anims(s)).toEqual(['waving'])
    s.setCrew(crew('idle'), 5_000)
    expect(anims(s)).toEqual(['cheering'])
  })

  it('cancela a cena em andamento e nenhuma começa enquanto durar', () => {
    const s = stageWith(NORMAL, ['typing', 'idle'], seeded(2))
    expect(s.play('help', 1)).toBe(true)
    s.celebrate('big', 2)
    expect(s.current).toBeNull()
    for (let t = 2; t < SHOW_MS.big; t += 500) {
      s.tick(t)
      expect(s.current).toBeNull()
    }
    s.setCrew(crew('idle', 'idle'), SHOW_MS.big - 100)
    expect(s.current).toBeNull()
  })

  it('um show menor não substitui o maior', () => {
    const s = stageWith(NORMAL, ['idle'])
    s.celebrate('big', 0)
    expect(s.celebrate('small', 1)).toBe(false)
    expect(s.celebrating).toBe('big')
    expect(s.celebrate('finale', 2)).toBe(true)
  })

  it('no fim do finale, com dois parados, brindam (antes da cerveja, toca-aqui)', () => {
    const s = stageWith(NORMAL, ['idle', 'idle'])
    s.celebrate('finale', 0)
    s.tick(SHOW_MS.finale)
    expect(s.current?.kind).toBe('toast')
    const m = stageWith(NORMAL, ['idle', 'idle'])
    m.setLife({ stretch: false, beerTime: false })
    m.celebrate('finale', 0)
    m.tick(SHOW_MS.finale)
    expect(m.current?.kind).toBe('highFive')
  })

  it('sem brinde depois do finale com um só parado', () => {
    const one = stageWith(NORMAL, ['idle', 'typing'])
    one.celebrate('finale', 0)
    one.tick(SHOW_MS.finale)
    expect(one.current?.kind).not.toBe('toast')
  })

  it('com movimento reduzido, não comemora', () => {
    const s = stageWith(NORMAL, ['idle'])
    s.setMotion(false, 0)
    expect(s.celebrate('finale', 0)).toBe(false)
    expect(anims(s)).toEqual(['idle'])
  })
})

describe('sem brinde antes da cerveja', () => {
  it('de manhã, as cenas sorteadas nunca são o brinde', () => {
    const s = stageWith(NORMAL, ['idle', 'idle'], seeded(9))
    s.setLife({ stretch: false, beerTime: false })
    for (let t = 0; t < 600_000; t += 500) {
      s.tick(t)
      arriveAll(s, t)
      expect(s.current?.kind).not.toBe('toast')
    }
  })
})

describe('alongamento', () => {
  const H = STRETCH_AFTER_MS

  it('depois de 1 h de trabalho, alonga no lugar de descanso antes de sentar, e a conta zera', () => {
    const s = stageWith(NORMAL, ['typing'])
    s.setLife({ stretch: true, beerTime: true })
    s.setCrew(crew('idle'), H)
    expect(goalOf(s, 0)).toMatchObject({ anim: 'stretching', spot: placesFor(NORMAL).rest.chair })
    arriveAll(s, H + 5_000)
    s.tick(H + 5_000 + STRETCH_MS - 1)
    expect(goalOf(s, 0).anim).toBe('stretching')
    s.tick(H + 5_000 + STRETCH_MS)
    expect(goalOf(s, 0).anim).not.toBe('stretching')
    // Voltou logo a trabalhar e parou de novo: a hora de trabalho começou do zero.
    s.setCrew(crew('typing'), H + 60_000)
    s.setCrew(crew('idle'), H + 120_000)
    expect(goalOf(s, 0).anim).not.toBe('stretching')
  })

  it('antes de 1 h, ou com a opção desligada, só senta', () => {
    const s = stageWith(NORMAL, ['typing'])
    s.setLife({ stretch: true, beerTime: true })
    s.setCrew(crew('idle'), H - 1)
    expect(goalOf(s, 0).anim).toBe('idle')
    const off = stageWith(NORMAL, ['typing'])
    off.setCrew(crew('idle'), H)
    expect(goalOf(off, 0).anim).toBe('idle')
  })

  it('10 min parado zera a hora de trabalho; menos que isso, ela continua', () => {
    const s = stageWith(NORMAL, ['typing'])
    s.setLife({ stretch: true, beerTime: true })
    s.setCrew(crew('idle'), 30 * 60_000)
    s.setCrew(crew('typing'), 35 * 60_000)
    s.setCrew(crew('idle'), H)
    expect(goalOf(s, 0).anim).toBe('stretching')
    const r = stageWith(NORMAL, ['typing'])
    r.setLife({ stretch: true, beerTime: true })
    r.setCrew(crew('idle'), 30 * 60_000)
    r.setCrew(crew('typing'), 41 * 60_000)
    r.setCrew(crew('idle'), H + 1)
    expect(goalOf(r, 0).anim).toBe('idle')
  })

  it('um evento no meio cancela o alongamento', () => {
    const s = stageWith(NORMAL, ['typing'])
    s.setLife({ stretch: true, beerTime: true })
    s.setCrew(crew('idle'), H)
    s.setCrew(crew('reading'), H + 1_000)
    expect(goalOf(s, 0).anim).toBe('reading')
    s.setCrew(crew('idle'), H + 2_000)
    expect(goalOf(s, 0).anim).toBe('idle')
  })

  it('com movimento reduzido, não alonga', () => {
    const s = stageWith(NORMAL, ['typing'])
    s.setLife({ stretch: true, beerTime: true })
    s.setMotion(false, 0)
    s.setCrew(crew('idle'), H)
    expect(goalOf(s, 0).anim).toBe('idle')
  })
})
