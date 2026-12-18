import { describe, expect, it } from 'vitest'
import {
  ANGRY_MS,
  DIZZY_MS,
  Flight,
  flightBounds,
  flightUnit,
  GIVE_UP_MS,
  heldFeet,
  HOP_MS,
  MIN_SPEED,
  parseGrab,
  parsePoint,
  parseWindowsLine,
  roofsOf,
  WALK_MAX_MS,
  type FlightPose,
  type Land,
  type Point,
  type Roof
} from './flight'

/** Os três monitores de quem pediu: chãos em alturas diferentes, e o da direita mais baixo. */
const LANDS: Land[] = [
  { x: -1920, y: 0, w: 1920, h: 1080, ground: 1080 },
  { x: 0, y: 0, w: 1920, h: 1080, ground: 1032 },
  { x: 1920, y: 187, w: 1920, h: 1080, ground: 1267 }
]

describe('roofsOf', () => {
  it('janela maximizada não dá telhado', () => {
    expect(roofsOf([{ x: 0, y: 0, w: 1920, h: 1032 }], LANDS)).toEqual([])
    expect(roofsOf([{ x: -8, y: -8, w: 1936, h: 1048 }], LANDS)).toEqual([])
  })

  it('janela solta dá um telhado de ponta a ponta', () => {
    expect(roofsOf([{ x: 400, y: 600, w: 500, h: 300 }], LANDS)).toEqual([{ x1: 400, x2: 900, y: 600 }])
  })

  it('a janela da frente cobrindo o meio do topo deixa dois trechos', () => {
    const front = { x: 600, y: 500, w: 100, h: 200 }
    const back = { x: 400, y: 600, w: 500, h: 300 }
    expect(roofsOf([front, back], LANDS)).toEqual([
      { x1: 600, x2: 700, y: 500 },
      { x1: 400, x2: 600, y: 600 },
      { x1: 700, x2: 900, y: 600 }
    ])
    // De trás, ela não cobre nada.
    expect(roofsOf([back, front], LANDS)).toContainEqual({ x1: 400, x2: 900, y: 600 })
  })

  it('a janela da frente que não passa pela altura do topo não corta nada', () => {
    const above = { x: 600, y: 300, w: 100, h: 300 }
    const below = { x: 600, y: 601, w: 100, h: 100 }
    const back = { x: 400, y: 600, w: 500, h: 300 }
    expect(roofsOf([above, below, back], LANDS)).toContainEqual({ x1: 400, x2: 900, y: 600 })
  })

  it('trecho estreito fica de fora', () => {
    expect(roofsOf([{ x: 400, y: 600, w: 59, h: 300 }], LANDS)).toEqual([])
    expect(roofsOf([{ x: 400, y: 600, w: 60, h: 300 }], LANDS)).toHaveLength(1)
    const front = { x: 459, y: 500, w: 300, h: 200 }
    expect(roofsOf([front, { x: 400, y: 600, w: 300, h: 300 }], LANDS)).toEqual([{ x1: 459, x2: 759, y: 500 }])
  })

  it('topo perto demais do alto ou do chão do monitor fica de fora', () => {
    const at = (y: number) => roofsOf([{ x: 400, y, w: 500, h: 300 }], LANDS)
    expect(at(59)).toEqual([])
    expect(at(60)).toHaveLength(1)
    expect(at(972)).toHaveLength(1)
    expect(at(973)).toEqual([])
  })

  it('telhado que passa de um monitor para outro é cortado na borda', () => {
    expect(roofsOf([{ x: 1700, y: 600, w: 500, h: 300 }], LANDS)).toEqual([
      { x1: 1700, x2: 1920, y: 600 },
      { x1: 1920, x2: 2200, y: 600 }
    ])
    // No da direita, 200 fica a 13 do alto: só sobra o trecho do meio.
    expect(roofsOf([{ x: 1700, y: 200, w: 500, h: 300 }], LANDS)).toEqual([{ x1: 1700, x2: 1920, y: 200 }])
  })
})

describe('parseWindowsLine', () => {
  it('lê posição e tamanho de cada janela', () => {
    const rects = [
      { x: 0, y: 0, w: 10, h: 20 },
      { x: -5, y: 1, w: 10, h: 8 }
    ]
    expect(parseWindowsLine('windows 0,0,10,20 -5,1,5,9')).toEqual(rects)
    expect(parseWindowsLine('windows 0,0,10,20 -5,1,5,9\r\n')).toEqual(rects)
  })

  it('sem janela nenhuma é uma lista vazia', () => {
    expect(parseWindowsLine('windows')).toEqual([])
    expect(parseWindowsLine('windows \r')).toEqual([])
  })

  it('linha de outro assunto ou estragada é nula', () => {
    const bad = ['windows 1,2,3', 'windows 1,2,3,4,5', 'playing', 'windows a,b,c,d', 'windows 0,0,10,20 x', 'windows2', '']
    for (const line of bad) {
      expect(parseWindowsLine(line), line).toBeNull()
    }
  })
})

const TICK = 16
const HOME: Point = { x: 1500, y: 1000 }
const ROOF: Roof = { x1: 400, x2: 900, y: 600 }
/** Do pouso até começar a voltar. */
const REACT_MS = DIZZY_MS + ANGRY_MS

interface Frame extends FlightPose {
  t: number
}

/** Avança a simulação como o main faz, de 16 em 16 ms, e devolve cada pose com a hora dela. */
function run(flight: Flight, from: number, ms: number): Frame[] {
  const frames: Frame[] = []
  for (let t = from + TICK; t <= from + ms; t += TICK) frames.push({ ...flight.step(t), t })
  return frames
}

/** Solto em `at` com a velocidade dada (px/s), no instante 160. */
function thrown(at: Point, v: Point = { x: 0, y: 0 }, { lands = LANDS, home = HOME } = {}): Flight {
  const flight = new Flight(lands, home, 0)
  for (let t = 0; t <= 160; t += TICK) {
    flight.hold({ x: at.x + (v.x * (t - 160)) / 1000, y: at.y + (v.y * (t - 160)) / 1000 }, t)
  }
  flight.release(160)
  return flight
}
const RELEASED = 160

const landing = (frames: Frame[]): Frame => frames.find((f) => f.anim === 'dizzy')!
const last = (frames: Frame[]): Frame => frames[frames.length - 1]
const firstDone = (frames: Frame[]): Frame => frames.find((f) => f.done)!
const inside = ({ x, y }: Point, margin = 0): boolean =>
  LANDS.some((l) => x >= l.x - margin && x <= l.x + l.w + margin && y >= l.y && y <= l.y + l.h)
/** No pulo de um monitor para outro, os pés cortam o canto entre os dois chãos. */
const CORNER = 40

describe('Flight: na mão e no ar', () => {
  it('na mão, os pés seguem o cursor e ele se debate', () => {
    const flight = new Flight(LANDS, HOME, 0)
    for (const [t, x] of [[16, 300], [32, 420], [48, 380]]) {
      flight.hold({ x, y: 500 }, t)
      expect(flight.step(t)).toMatchObject({ x, y: 500, anim: 'flailing', done: false })
    }
    // Parado na mão por muito tempo: nada muda.
    expect(flight.step(60_000)).toMatchObject({ x: 380, y: 500, anim: 'flailing', done: false })
  })

  it('solto parado, cai reto até o chão do monitor', () => {
    expect(landing(run(thrown({ x: 500, y: 300 }), RELEASED, 3_000))).toMatchObject({ x: 500, y: 1032 })
  })

  it('para no primeiro telhado embaixo dele', () => {
    const flight = thrown({ x: 500, y: 300 })
    flight.setRoofs([{ ...ROOF, y: 800 }, ROOF])
    const frames = run(flight, RELEASED, 3_000)
    expect(landing(frames)).toMatchObject({ x: 500, y: 600 })
    expect(Math.max(...frames.slice(0, 100).map((f) => f.y))).toBe(600)
  })

  it('telhado que chega no meio da queda ainda vale', () => {
    const flight = thrown({ x: 500, y: 300 })
    run(flight, RELEASED, 200)
    flight.setRoofs([ROOF])
    expect(landing(run(flight, RELEASED + 200, 3_000)).y).toBe(600)
  })

  it('a queda forte quica uma vez; a fraca não', () => {
    const rises = (y: number): number => {
      const ys = run(thrown({ x: 500, y }), RELEASED, 1_600).map((f) => f.y)
      return ys.filter((v, i) => i > 0 && i < ys.length - 1 && v < ys[i - 1] && ys[i - 1] >= (ys[i - 2] ?? 0)).length
    }
    expect(rises(300)).toBeGreaterThan(0)
    // Uma queda de 60 chega a ~560 px/s, abaixo dos 600 do quique.
    expect(rises(972)).toBe(0)
  })

  it('jogado para a direita, passa para o monitor da direita', () => {
    const pose = landing(run(thrown({ x: 1500, y: 600 }, { x: 3_000, y: -600 }), RELEASED, 6_000))
    expect(pose.x).toBeGreaterThan(1920)
    expect(pose.y).toBe(1267)
  })

  it('jogado para qualquer lado, quica nas bordas de fora e nunca sai dos monitores', () => {
    for (const start of [{ x: -1500, y: 400 }, { x: 900, y: 500 }, { x: 3500, y: 700 }]) {
      for (let a = 0; a < 360; a += 15) {
        const v = { x: 3_400 * Math.cos((a * Math.PI) / 180), y: 3_400 * Math.sin((a * Math.PI) / 180) }
        const frames = run(thrown(start, v), RELEASED, 8_000)
        expect(landing(frames), `${start.x} a ${a}°`).toBeDefined()
        const air = frames.filter((f) => f.anim === 'flailing')
        expect(air.every((f) => inside(f)), `${start.x} a ${a}°`).toBe(true)
      }
    }
  })

  it('a borda de fora devolve com 60% da velocidade', () => {
    const frames = run(thrown({ x: 3700, y: 400 }, { x: 2_000, y: 0 }), RELEASED, 300)
    expect((frames[10].x - frames[15].x) / (5 * TICK / 1000)).toBeCloseTo(1_200, 0)
  })

  it('a velocidade é a dos últimos 100 ms, com teto de 3 500 px/s', () => {
    const speed = (flight: Flight, from: number): number => {
      const [a, b] = run(flight, from, 2 * TICK)
      return ((b.x - a.x) / TICK) * 1000
    }
    expect(speed(thrown({ x: 500, y: 300 }, { x: 1_000, y: 0 }), RELEASED)).toBeCloseTo(1_000, 0)
    expect(speed(thrown({ x: 500, y: 300 }, { x: 20_000, y: 0 }), RELEASED)).toBeCloseTo(3_500, 0)

    // Mexeu rápido, parou 200 ms e só então soltou: cai reto.
    const flight = new Flight(LANDS, HOME, 0)
    flight.hold({ x: 100, y: 300 }, 0)
    for (let t = 16; t <= 208; t += TICK) flight.hold({ x: 500, y: 300 }, t)
    flight.release(208)
    expect(speed(flight, 208)).toBe(0)
  })

  it('o chão é sólido mesmo com outro monitor embaixo', () => {
    const lands = [
      { x: 0, y: 1080, w: 1920, h: 1080, ground: 2112 },
      { x: 0, y: 0, w: 1920, h: 1080, ground: 1080 }
    ]
    const flight = thrown({ x: 500, y: 100 }, { x: 0, y: 3_400 }, { lands })
    const frames = run(flight, RELEASED, 3_000)
    expect(landing(frames).y).toBe(1080)
    expect(Math.max(...frames.map((f) => f.y))).toBe(1080)
  })
})

describe('Flight: reação e volta', () => {
  it('fica tonto, depois bravo, depois volta a pé', () => {
    const frames = run(thrown({ x: 500, y: 300 }), RELEASED, 12_000)
    const start = landing(frames).t
    const at = (ms: number) => frames.find((f) => f.t >= start + ms)!
    expect(at(DIZZY_MS - TICK).anim).toBe('dizzy')
    expect(at(DIZZY_MS).anim).toBe('angry')
    expect(at(REACT_MS - TICK).anim).toBe('angry')
    expect(at(REACT_MS - TICK)).toMatchObject({ x: 500, y: 1032 })
    expect(at(REACT_MS + TICK).anim).toBe('stomping')
    expect(at(REACT_MS + 10 * TICK).x).toBeGreaterThan(500)
  })

  it.each([
    ['esquerda', { x: -1900, y: 500 }],
    ['meio', { x: 100, y: 500 }],
    ['direita', { x: 3800, y: 500 }]
  ])('volta do monitor da %s até o lugar dele', (_, from) => {
    const frames = run(thrown(from), RELEASED, 25_000)
    const done = firstDone(frames)
    expect(done).toMatchObject(HOME)
    expect(last(frames)).toMatchObject({ ...HOME, done: true })
    // Andando no chão de cada monitor: os pulos (que saem do chão) não contam na caminhada.
    const walking = frames.filter((f) => f.anim === 'stomping' && !f.done && LANDS.some((l) => l.ground === f.y))
    expect(walking.length * TICK).toBeLessThanOrEqual(WALK_MAX_MS + 3 * TICK)
    expect(frames.every((f) => inside(f, CORNER))).toBe(true)
  })

  it('perto do lugar, anda no passo mínimo', () => {
    const frames = run(thrown({ x: 1300, y: 900 }), RELEASED, 8_000)
    const walking = frames.filter((f) => f.anim === 'stomping' && f.y === 1032)
    expect((walking[21].x - walking[1].x) / (20 * TICK / 1000)).toBeCloseTo(MIN_SPEED, 0)
  })

  it('entre chãos de alturas diferentes ele pula; na mesma altura, segue andando', () => {
    // Do meio (1032) para o da direita (1267): um pulo da borda, com arco para cima.
    const hops = run(thrown({ x: 1800, y: 900 }, undefined, { home: { x: 2500, y: 1200 } }), RELEASED, 20_000)
    expect(firstDone(hops)).toMatchObject({ x: 2500, y: 1200 })
    const crossing = hops.filter((f) => f.anim === 'stomping' && f.x >= 1900 && f.x < 2000)
    expect(Math.min(...crossing.map((f) => f.y))).toBeCloseTo(1032 - 40, 0)

    const level = LANDS.map((l) => ({ ...l, y: 0, ground: 1032 }))
    const walk = run(thrown({ x: 1800, y: 900 }, undefined, { lands: level, home: { x: 2500, y: 1000 } }), RELEASED, 20_000)
    const crossed = walk.filter((f) => f.anim === 'stomping' && f.x >= 1900 && f.x < 2000)
    expect(crossed.length).toBeGreaterThan(0)
    expect(crossed.every((f) => f.y === 1032)).toBe(true)
  })

  it('na ponta do telhado, cai para o chão e segue andando, sem ficar tonto de novo', () => {
    const flight = thrown({ x: 500, y: 300 })
    flight.setRoofs([ROOF])
    const frames = run(flight, RELEASED, 25_000)
    const back = frames.slice(frames.findIndex((f) => f.anim === 'stomping'))
    expect(back.some((f) => f.y === 600 && f.x > 880)).toBe(true)
    expect(back.filter((f) => f.y === 600).every((f) => f.x <= 900)).toBe(true)
    const ground = back.filter((f) => f.y === 1032)
    expect(ground[0].x).toBeGreaterThan(900)
    expect(ground[0].x).toBeLessThan(920)
    expect(ground.some((f) => f.x > 1400)).toBe(true)
    expect(back.some((f) => f.anim === 'dizzy' || f.anim === 'angry')).toBe(false)
    expect(firstDone(back)).toMatchObject(HOME)
  })

  it('na ponta do telhado, cai para o telhado de baixo', () => {
    const flight = thrown({ x: 500, y: 300 })
    flight.setRoofs([ROOF, { x1: 700, x2: 1200, y: 800 }])
    const frames = run(flight, RELEASED, 25_000)
    expect(frames.some((f) => f.y === 800 && f.x > 1100)).toBe(true)
    expect(firstDone(frames)).toMatchObject(HOME)
  })

  it('olha para o lado em que anda', () => {
    const walking = (from: number) =>
      run(thrown({ x: from, y: 900 }), RELEASED, 20_000).filter((f) => f.anim === 'stomping' && f.y === 1032)
    const right = walking(300)
    const left = walking(1800)
    expect(right.length > 0 && right.every((f) => !f.flip)).toBe(true)
    expect(left.length > 0 && left.every((f) => f.flip)).toBe(true)
  })

  it('telhado que some com ele em cima: cai até o chão', () => {
    const flight = thrown({ x: 500, y: 300 })
    flight.setRoofs([ROOF])
    const before = run(flight, RELEASED, 1_600)
    expect(last(before)).toMatchObject({ anim: 'dizzy', y: 600 })
    flight.setRoofs([])
    expect(last(run(flight, last(before).t, 1_200))).toMatchObject({ x: 500, y: 1032 })
  })

  it('janela que não para de se mexer: desiste em 15 s e pula para casa', () => {
    // A janela sobe e desce embaixo dele no monitor inteiro: cada mudança o derruba.
    const flight = thrown({ x: 100, y: 300 })
    const frames: Frame[] = []
    for (let t = RELEASED; t < 30_000; t += 200) {
      flight.setRoofs((t - RELEASED) % 400 === 0 ? [{ x1: 0, x2: 1920, y: 600 }] : [])
      frames.push(...run(flight, t, 200))
    }
    const back = landing(frames).t + REACT_MS
    expect(firstDone(frames).t).toBeLessThanOrEqual(back + GIVE_UP_MS + HOP_MS + 2 * TICK)
  })

  it('telhado que some e volta sempre no mesmo ponto não o prende além dos 15 s', () => {
    const flight = thrown({ x: 100, y: 300 })
    const frames: Frame[] = []
    let y = 600
    for (let t = RELEASED; t < 30_000; t += TICK) {
      // Um elevador: o telhado desce junto com ele e some logo depois, então ele nunca anda.
      const pose = flight.step(t)
      frames.push({ ...pose, t })
      y = pose.y < 900 ? pose.y + 1 : 600
      flight.setRoofs([{ x1: 0, x2: 1920, y }])
      if (pose.done) break
    }
    const back = landing(frames)
    expect(back).toBeDefined()
    expect(last(frames).done).toBe(true)
    expect(last(frames).t).toBeLessThanOrEqual(back.t + REACT_MS + GIVE_UP_MS + HOP_MS + 2 * TICK)
  })

  it('o lugar dele muda no meio da volta: termina no lugar novo', () => {
    const flight = thrown({ x: 300, y: 900 })
    const t = RELEASED + 6_000
    expect(last(run(flight, RELEASED, 6_000)).anim).toBe('stomping')
    flight.setHome({ x: 200, y: 950 })
    const frames = run(flight, t, 20_000)
    expect(firstDone(frames)).toMatchObject({ x: 200, y: 950 })
  })

  it('o lugar dele muda durante o pulo final: termina no lugar novo', () => {
    const flight = thrown({ x: 500, y: 900 })
    run(flight, RELEASED, 1_008)
    flight.hurry(RELEASED + 1_008)
    run(flight, RELEASED + 1_008, 256)
    flight.setHome({ x: 700, y: 950 })
    expect(last(run(flight, RELEASED + 1_264, 344))).toMatchObject({ x: 700, y: 950, done: true })
  })
})

describe('Flight: pressa e imprevistos', () => {
  it('chamado enquanto está tonto, pula direto para casa', () => {
    const flight = thrown({ x: -1000, y: 900 })
    const before = last(run(flight, RELEASED, 1_008))
    expect(before.anim).toBe('dizzy')
    flight.hurry(before.t)
    expect(last(run(flight, before.t, 600))).toMatchObject({ ...HOME, done: true })
  })

  it('chamado no ar, pula direto para casa', () => {
    const flight = thrown({ x: 500, y: 100 })
    run(flight, RELEASED, 96)
    flight.hurry(RELEASED + 96)
    expect(last(run(flight, RELEASED + 96, 600))).toMatchObject({ ...HOME, done: true })
  })

  it('chamado na mão, só pula ao ser solto', () => {
    const flight = new Flight(LANDS, HOME, 0)
    flight.hold({ x: 300, y: 400 }, 16)
    flight.hurry(20)
    expect(flight.step(2_000)).toMatchObject({ x: 300, y: 400, anim: 'flailing', done: false })
    flight.release(2_000)
    expect(last(run(flight, 2_000, 600))).toMatchObject({ ...HOME, done: true })
  })

  it('chamar de novo no meio do pulo não recomeça o pulo', () => {
    const flight = thrown({ x: 500, y: 900 })
    flight.hurry(RELEASED)
    for (let t = RELEASED + TICK; t <= RELEASED + 600; t += TICK) {
      flight.hurry(t)
      flight.step(t)
    }
    expect(flight.step(RELEASED + 608).done).toBe(true)
  })

  it('salto de 5 s no relógio (PC suspenso), em qualquer ponto: continua dentro dos monitores e termina', () => {
    for (let at = 48; at < 12_000; at += 400) {
      const flight = thrown({ x: -1500, y: 200 }, { x: 2_000, y: -500 })
      flight.setRoofs([ROOF])
      const before = last(run(flight, RELEASED, at))
      const woke = { ...flight.step(before.t + 5_000), t: before.t + 5_000 }
      expect(Number.isFinite(woke.x) && Number.isFinite(woke.y) && inside(woke), `${at}`).toBe(true)
      const after = run(flight, woke.t, 25_000)
      expect(after.every((f) => inside(f, CORNER)), `${at}`).toBe(true)
      expect(last(after), `${at}`).toMatchObject({ ...HOME, done: true })
    }
  })

  it('solto fora de todos os monitores, pula para casa', () => {
    const flight = thrown({ x: 9_000, y: 400 })
    expect(last(run(flight, RELEASED, 600))).toMatchObject({ ...HOME, done: true })
  })

  it('sem monitor vizinho no caminho, pula para casa', () => {
    const lands = [
      { x: 0, y: 0, w: 1000, h: 1000, ground: 1000 },
      { x: 1500, y: 0, w: 1000, h: 1000, ground: 1000 }
    ]
    const home = { x: 2000, y: 900 }
    const frames = run(thrown({ x: 900, y: 800 }, undefined, { lands, home }), RELEASED, 8_000)
    expect(last(frames)).toMatchObject({ ...home, done: true })
  })
})

describe('pedidos do widget', () => {
  const grab = { slot: 2, size: 96, x: 120.5, y: 250, still: false, costume: null }

  it('parseGrab: aceita um pedido certo e só os campos dele', () => {
    expect(parseGrab(grab)).toEqual(grab)
    // 8: barra de tarefas baixa numa escala alta.
    expect(parseGrab({ ...grab, slot: 5, size: 8, still: true, outro: 1 })).toEqual({ ...grab, slot: 5, size: 8, still: true })
  })

  it('parseGrab: ele voa com a roupa que vestia; festa desconhecida ou ausente vira sem roupa, e ele voa assim mesmo', () => {
    expect(parseGrab({ ...grab, costume: 'christmas' })).toEqual({ ...grab, costume: 'christmas' })
    for (const costume of ['natal', 3, {}, undefined]) expect(parseGrab({ ...grab, costume })).toEqual(grab)
  })

  it.each([
    ['slot 6', { ...grab, slot: 6 }],
    ['slot negativo', { ...grab, slot: -1 }],
    ['slot 1,5', { ...grab, slot: 1.5 }],
    ['x NaN', { ...grab, x: NaN }],
    ['y infinito', { ...grab, y: Infinity }],
    ['tamanho 7', { ...grab, size: 7 }],
    ['tamanho 257', { ...grab, size: 257 }],
    ['tamanho NaN', { ...grab, size: NaN }],
    ['still ausente', { ...grab, still: undefined }],
    ['null', null],
    ['string', '2']
  ])('parseGrab: recusa %s', (_name, raw) => {
    expect(parseGrab(raw)).toBeNull()
  })

  it('parsePoint: só dois números de verdade', () => {
    expect(parsePoint({ x: -3, y: 4.5, z: 1 })).toEqual({ x: -3, y: 4.5 })
    for (const raw of [null, 'x', {}, { x: 1 }, { x: 1, y: '2' }, { x: NaN, y: 2 }]) expect(parsePoint(raw)).toBeNull()
  })
})

describe('heldFeet', () => {
  const land = LANDS[1]

  it('os pés ficam 24 pixels de arte abaixo do cursor', () => {
    expect(heldFeet({ x: 500, y: 300 }, 96, land)).toEqual({ x: 500, y: 372 })
    expect(heldFeet({ x: 500, y: 300 }, 32, land)).toEqual({ x: 500, y: 324 })
  })

  it('perto da borda de baixo ou em cima da barra de tarefas, param no chão', () => {
    expect(heldFeet({ x: 500, y: 1000 }, 96, land)).toEqual({ x: 500, y: 1032 })
    expect(heldFeet({ x: 500, y: 1079 }, 32, land)).toEqual({ x: 500, y: 1032 })
  })

  it('não passam das laterais', () => {
    expect(heldFeet({ x: -5, y: 300 }, 96, land).x).toBe(0)
    expect(heldFeet({ x: 1930, y: 300 }, 96, land).x).toBe(1920)
  })

  it('solto na mão em cima da barra, ele fica no monitor (não pula para casa)', () => {
    const f = new Flight(LANDS, { x: 100, y: 1070 }, 0)
    f.hold(heldFeet({ x: 900, y: 1070 }, 32, land), 0)
    f.release(16)
    expect(f.step(32).anim).not.toBe('stomping')
  })
})

describe('flightBounds', () => {
  it('os pés ficam no centro da base, em números inteiros', () => {
    const b = flightBounds({ x: 500.4, y: 800.6 }, 96)
    expect(b.x + b.w / 2).toBeCloseTo(500, 0)
    expect(b.y + b.h).toBe(801)
    for (const v of Object.values(flightBounds({ x: 10.3, y: 20.7 }, 25.6))) expect(Number.isInteger(v)).toBe(true)
  })

  it('o quadro inteiro cabe em qualquer escala de tela, com a escala da arte arredondada', () => {
    for (const size of [16, 25.6, 32, 85.4, 96, 256]) {
      for (const scale of [1, 1.25, 1.5, 1.75, 2, 2.25, 2.5, 3, 3.5]) {
        expect(flightBounds({ x: 0, y: 0 }, size).w).toBeGreaterThanOrEqual((32 * flightUnit(size, scale)) / scale)
      }
    }
  })
})
