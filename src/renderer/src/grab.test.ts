import { beforeEach, describe, expect, it } from 'vitest'
import { BuddyGrab, GRAB_PX, GrabTrack, withAway } from './grab'

describe('GrabTrack', () => {
  it('soltar depois de tremer 3 px é um clique', () => {
    const track = new GrabTrack()
    track.down({ x: 10, y: 10 })
    expect(track.move({ x: 13, y: 10 })).toBe(false)
    expect(track.move({ x: 10, y: 13 })).toBe(false)
    expect(track.up()).toBe('click')
  })

  it('a 4 px do começo agarra, uma vez só, e soltar é um arremesso', () => {
    const track = new GrabTrack()
    track.down({ x: 10, y: 10 })
    expect(track.move({ x: 10, y: 10 - GRAB_PX })).toBe(true)
    expect(track.move({ x: 90, y: 90 })).toBe(false)
    // Voltar ao ponto de partida não desfaz.
    expect(track.move({ x: 10, y: 10 })).toBe(false)
    expect(track.up()).toBe('throw')
  })

  it('mover sem apertar não agarra', () => {
    const track = new GrabTrack()
    expect(track.move({ x: 100, y: 0 })).toBe(false)
    expect(track.up()).toBeNull()
  })

  it('soltar de novo (pointerup seguido de lostpointercapture) não conta', () => {
    const track = new GrabTrack()
    track.down({ x: 0, y: 0 })
    track.move({ x: 5, y: 0 })
    expect(track.up()).toBe('throw')
    expect(track.up()).toBeNull()
    expect(track.move({ x: 50, y: 0 })).toBe(false)
  })

  it('cada aperto começa do zero', () => {
    const track = new GrabTrack()
    track.down({ x: 0, y: 0 })
    track.move({ x: 5, y: 0 })
    track.up()
    track.down({ x: 50, y: 0 })
    expect(track.pressed).toBe(true)
    expect(track.up()).toBe('click')
    expect(track.pressed).toBe(false)
  })
})

describe('BuddyGrab', () => {
  it('agarrar manda ao main a roupa que ele veste naquela hora', () => {
    const grabs: unknown[] = []
    const port = { grab: (g: unknown) => void grabs.push(g), throwBuddy: () => {}, buddyHome: () => {}, setInteractive: () => {} }
    const options = { slot: 1, away: false, size: 96, costume: null, still: () => false, onClick: () => {}, onGrab: () => {} }
    const g = new BuddyGrab(port, new Set(), options)
    // A festa começou (ou foi trocada nas configurações) depois de ele aparecer.
    g.options = { ...options, costume: 'christmas' }
    g.frame({ feet: { x: 100, y: 130 }, box: { x: 82, y: 64 } }, false)
    g.press({ x: 100, y: 100 })
    g.move({ x: 110, y: 100 })
    expect(grabs).toEqual([{ slot: 1, size: 96, x: 100, y: 130, still: false, costume: 'christmas' }])
  })

  let carried: Set<number>
  let sent: unknown[][]
  let clicks: number[]
  let grabs: number[]

  beforeEach(() => {
    carried = new Set()
    sent = []
    clicks = []
    grabs = []
  })

  const at = (x: number) => ({ feet: { x, y: 130 }, box: { x: x - 18, y: 64 } })

  /** Um boneco já desenhado em `x`. `sent` junta o que todos mandaram ao main. */
  const buddy = (slot: number, x = 100 * (slot + 1)): BuddyGrab => {
    const port = {
      grab: (g: { slot: number }) => void sent.push(['grab', g.slot]),
      throwBuddy: (s: number) => void sent.push(['throw', s]),
      buddyHome: (s: number, p: unknown) => void sent.push(['home', s, p]),
      setInteractive: (on: boolean) => void sent.push(['mouse', on])
    }
    const g = new BuddyGrab(port, carried, {
      slot,
      away: false,
      size: 96,
      costume: null,
      still: () => false,
      onClick: () => void clicks.push(slot),
      onGrab: () => void grabs.push(slot)
    })
    g.frame(at(x), false)
    return g
  }
  const pull = (g: BuddyGrab): void => {
    g.press({ x: 0, y: 0 })
    g.move({ x: GRAB_PX, y: 0 })
  }
  const away = (g: BuddyGrab, on: boolean): void => void (g.options = { ...g.options, away: on })

  it('clicar não fala com o main; puxar agarra uma vez, com os pés dele', () => {
    const g = buddy(1)
    g.press({ x: 0, y: 0 })
    g.release(true)
    expect([clicks, grabs, sent]).toEqual([[1], [], []])
    pull(g)
    g.move({ x: 50, y: 0 })
    expect([clicks, grabs, sent]).toEqual([[1], [1], [['grab', 1]]])
  })

  it('outro boneco pode ser jogado com o primeiro no ar, e cada um fala só de si', () => {
    const first = buddy(1)
    const second = buddy(2)
    pull(first)
    first.release(true)
    pull(second)
    second.release(true)
    second.frame(at(400), false)
    second.unmount()
    expect(sent).toEqual([
      ['grab', 1],
      ['throw', 1],
      ['grab', 2],
      ['throw', 2],
      ['home', 2, { x: 400, y: 130 }],
      ['home', 2, null]
    ])
  })

  it('o mesmo é recusado até o voo dele acabar, mesmo antes de o widget o esconder', () => {
    const g = buddy(1)
    pull(g)
    g.release(true)
    pull(g)
    g.release(true)
    expect(sent).toEqual([['grab', 1], ['throw', 1]])
    expect(grabs).toEqual([1])
  })

  it('só o agarrado conta onde é o lugar dele, e só quando os pés mudam 1 px', () => {
    const first = buddy(1)
    const second = buddy(2)
    pull(first)
    sent = []
    first.frame(at(200.9), true)
    second.frame(at(350), true)
    expect(sent).toEqual([])
    first.frame(at(201), true)
    expect(sent).toEqual([['home', 1, { x: 201, y: 130 }]])
  })

  it('sem lugar na janela: avisa uma vez só que o voo acaba', () => {
    const g = buddy(1)
    pull(g)
    sent = []
    expect(g.frame(null, false)).toBeNull()
    g.frame(null, false)
    expect(sent).toEqual([['home', 1, null]])
  })

  it('o voo acabou: não fala mais com o main, e dá para agarrar de novo', () => {
    const g = buddy(1)
    pull(g)
    g.release(true)
    carried.delete(1)
    g.frame(at(300), false)
    g.unmount()
    pull(g)
    expect(sent).toEqual([['grab', 1], ['throw', 1], ['grab', 1]])
  })

  it('o voo acabou com ele ainda na mão: soltar não arremessa', () => {
    const g = buddy(1)
    pull(g)
    carried.delete(1)
    g.release(true)
    expect(sent).toEqual([['grab', 1]])
    expect(clicks).toEqual([])
  })

  it('na mão, a área fica nem que ele ande ou já esteja fora; solto, some e devolve o mouse', () => {
    const g = buddy(1)
    g.enter()
    pull(g)
    away(g, true)
    sent = []
    expect(g.frame(at(200), true)).toEqual({ x: 182, y: 64 })
    expect(sent).toEqual([])
    g.release(true)
    expect(g.frame(at(200), false)).toBeNull()
    g.frame(at(200), false)
    expect(sent).toEqual([['throw', 1], ['mouse', false]])
    away(g, false)
    expect(g.frame(at(200), false)).toEqual({ x: 182, y: 64 })
  })

  it('andando, a área some e devolve o mouse', () => {
    const g = buddy(1)
    g.enter()
    expect(g.frame(at(200), true)).toBeNull()
    expect(sent).toEqual([['mouse', true], ['mouse', false]])
  })

  it('a área foi tirada com ele na mão (click-through, reação desligada): solta e devolve o mouse', () => {
    const g = buddy(1)
    g.enter()
    pull(g)
    sent = []
    g.disable()
    expect(sent).toEqual([['throw', 1], ['mouse', false]])
  })

  it('a área foi tirada no meio de um clique: não vira clique', () => {
    const g = buddy(1)
    g.press({ x: 0, y: 0 })
    g.disable()
    expect([clicks, sent]).toEqual([[], []])
  })

  it('desmontar na mão ou no ar acaba o voo e devolve o mouse', () => {
    const held = buddy(1)
    held.enter()
    pull(held)
    sent = []
    held.unmount()
    expect(sent).toEqual([['home', 1, null], ['mouse', false]])

    const flying = buddy(2)
    pull(flying)
    flying.release(true)
    sent = []
    flying.unmount()
    expect(sent).toEqual([['home', 2, null]])
  })

  it('desmontar já de volta não fala com o main', () => {
    const g = buddy(1)
    pull(g)
    g.release(true)
    carried.delete(1)
    sent = []
    g.unmount()
    expect(sent).toEqual([])
  })

  it('um segundo ponteiro com ele na mão solta o primeiro', () => {
    const g = buddy(1)
    pull(g)
    g.press({ x: 10, y: 0 })
    expect(sent).toEqual([['grab', 1], ['throw', 1]])
    g.release(false)
    expect(sent).toHaveLength(2)
    expect(clicks).toEqual([])
  })

  it('cancelar ou perder a captura nunca vira clique, mas solta quem está na mão', () => {
    const g = buddy(1)
    g.press({ x: 0, y: 0 })
    g.release(false)
    expect([clicks, sent]).toEqual([[], []])
    pull(g)
    g.release(false)
    expect(sent).toEqual([['grab', 1], ['throw', 1]])
  })
})

describe('withAway', () => {
  it('cada boneco sai e volta sem mexer nos outros', () => {
    const two = withAway(withAway(new Set(), { slot: 1, out: true }), { slot: 2, out: true })
    expect([...two]).toEqual([1, 2])
    expect([...withAway(two, { slot: 1, out: false })]).toEqual([2])
  })

  it('voltar sem ter saído (solto antes de a janelinha aparecer) não muda nada: nem redesenha', () => {
    const one = new Set([1])
    expect(withAway(one, { slot: 2, out: false })).toBe(one)
  })
})
