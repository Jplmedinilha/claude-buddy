import { ipcMain, powerMonitor, screen, BrowserWindow } from 'electron'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Away } from '../shared/flight'
import { createFlightControl, type FlightControl } from './flight'

/** Um `electron` falso: a janela guarda o que o main fez com ela e, como a de verdade, lança exceção depois de destruída. */
const fake = vi.hoisted(() => ({ windows: [] as unknown[] }))

vi.mock('electron', async () => {
  const { EventEmitter } = await import('node:events')
  class FakeWindow extends EventEmitter {
    visible = false
    destroyed = false
    opacity = 1
    bounds = { x: 100, y: 700, width: 600, height: 250 }
    sent: [string, unknown][] = []
    webContents = Object.assign(new EventEmitter(), {
      send: (channel: string, value: unknown) => void this.sent.push([channel, value]),
      setWindowOpenHandler: () => undefined
    })
    constructor() {
      super()
      fake.windows.push(this)
    }
    private alive(): void {
      if (this.destroyed) throw new TypeError('Object has been destroyed')
    }
    getPosition = () => (this.alive(), [this.bounds.x, this.bounds.y])
    setBounds = (b: typeof this.bounds) => (this.alive(), void (this.bounds = b))
    getOpacity = () => (this.alive(), this.opacity)
    setOpacity = (o: number) => (this.alive(), void (this.opacity = o))
    isVisible = () => (this.alive(), this.visible)
    showInactive = () => (this.alive(), void (this.visible = true))
    hide = () => {
      this.alive()
      this.visible = false
      this.emit('hide')
    }
    isDestroyed = () => this.destroyed
    destroy = () => {
      if (this.destroyed) return
      this.destroyed = true
      this.visible = false
      this.emit('closed')
    }
    moveTop = () => this.alive()
    setAlwaysOnTop = () => undefined
    setIgnoreMouseEvents = () => undefined
    loadFile = () => undefined
    loadURL = () => undefined
  }
  // Em DIP. Em pixels, o da esquerda vai de 0 a 1920 (100%) e o da direita de 1920 a 4800 (150%).
  const displays = [
    { bounds: { x: 0, y: 0, width: 1920, height: 1080 }, workArea: { x: 0, y: 0, width: 1920, height: 1032 }, scale: 1 },
    { bounds: { x: 1920, y: 0, width: 1920, height: 1200 }, workArea: { x: 1920, y: 0, width: 1920, height: 1152 }, scale: 1.5 }
  ]
  const displayAt = (x: number) => displays[x >= 1920 ? 1 : 0]
  const toDip = (x: number, y: number, { bounds, scale }: (typeof displays)[number]) => ({
    x: bounds.x + (x - bounds.x) / scale,
    y: y / scale
  })
  type R = { x: number; y: number; width: number; height: number }
  return {
    app: { isPackaged: true, getPath: () => '.' },
    BrowserWindow: FakeWindow,
    ipcMain: new EventEmitter(),
    powerMonitor: new EventEmitter(),
    screen: Object.assign(new EventEmitter(), {
      getAllDisplays: () => displays,
      getDisplayNearestPoint: (p: { x: number }) => displayAt(p.x),
      getCursorScreenPoint: () => ({ x: 700, y: 300 }),
      // Cada ponto usa a escala do monitor em que cai; o retângulo inteiro usa uma só, a do monitor em que mais está.
      screenToDipPoint: (p: { x: number; y: number }) => toDip(p.x, p.y, displayAt(p.x)),
      screenToDipRect: (_win: unknown, r: R) => {
        const display = displayAt(r.x + r.width / 2)
        return { ...toDip(r.x, r.y, display), width: r.width / display.scale, height: r.height / display.scale }
      }
    })
  }
})

interface View {
  visible: boolean
  destroyed: boolean
  opacity: number
  bounds: { x: number; y: number; width: number; height: number }
  sent: [string, unknown][]
  webContents: { emit(event: string): void }
  destroy(): void
}

const GRAB = { slot: 2, size: 96, x: 50, y: 250, still: false, costume: 'christmas' }

describe('createFlightControl', () => {
  let widget: View
  let control: FlightControl
  let scans: boolean[]

  const views = (): View[] => fake.windows.slice(1) as View[]
  const from = (page: View, channel: string, ...values: unknown[]): void =>
    void ipcMain.emit(channel, { sender: page.webContents } as never, ...values)
  /** O que o widget ouviu sobre quem está fora, na ordem. */
  const away = (): string[] =>
    widget.sent
      .filter(([channel]) => channel === 'buddy:away')
      .map(([, value]) => value as Away)
      .map(({ slot, out }) => `${slot} ${out ? 'fora' : 'voltou'}`)
  const slotsOf = (view: View): number[] => [...new Set(view.sent.map(([, look]) => (look as { slot: number }).slot))]
  const pass = (ms: number): void => void vi.advanceTimersByTime(ms)

  /** Agarra e responde pela janelinha: assinou os canais, recebeu o desenho e o desenhou. */
  const grabAndDraw = (grab: object = GRAB): View => {
    from(widget, 'buddy:grab', grab)
    const view = views().at(-1)!
    from(view, 'buddy:flight-ready')
    pass(32)
    from(view, 'buddy:flight-ready')
    return view
  }

  beforeEach(() => {
    vi.useFakeTimers()
    fake.windows.length = 0
    ipcMain.removeAllListeners()
    screen.removeAllListeners()
    powerMonitor.removeAllListeners()
    const win = new BrowserWindow()
    widget = win as unknown as View
    scans = []
    control = createFlightControl({ win, watchWindows: (on) => void scans.push(on) })
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  it('agarrar, soltar e voltar: o widget só o esconde depois do primeiro desenho, e no fim tudo para', () => {
    from(widget, 'buddy:grab', GRAB)
    const [view] = views()
    expect(scans).toEqual([true])
    from(view, 'buddy:flight-ready')
    pass(32)
    expect(view.sent).toEqual([['buddy:flight', { slot: 2, size: 96, anim: 'flailing', flip: false, costume: 'christmas' }]])
    // À mostra, mas transparente: ainda não desenhou.
    expect([view.visible, view.opacity, away()]).toEqual([true, 0, []])
    from(view, 'buddy:flight-ready')
    expect([view.opacity, away()]).toEqual([1, ['2 fora']])

    from(widget, 'buddy:throw', 2)
    pass(30_000)
    expect(away()).toEqual(['2 fora', '2 voltou'])
    expect(scans).toEqual([true, false])
    expect(view.visible).toBe(false)
    expect(view.sent.map(([, look]) => (look as { anim: string }).anim)).toEqual(['flailing', 'dizzy', 'angry', 'stomping'])
  })

  it('a página do widget recarrega com ele na mão: o voo acaba e dá para agarrar de novo', () => {
    const view = grabAndDraw()
    widget.webContents.emit('did-start-loading')
    expect(away()).toEqual(['2 fora', '2 voltou'])
    expect(scans).toEqual([true, false])
    pass(50)
    expect(view.visible).toBe(false)
    from(widget, 'buddy:grab', GRAB)
    pass(32)
    from(view, 'buddy:flight-ready')
    expect(away()).toEqual(['2 fora', '2 voltou', '2 fora'])
  })

  it('ao chegar, a janelinha espera o widget redesenhar o boneco antes de sumir', () => {
    const view = grabAndDraw()
    from(widget, 'buddy:throw', 2)
    while (away().length < 2) pass(1)
    expect([away(), view.visible]).toEqual([['2 fora', '2 voltou'], true])
    pass(50)
    expect(view.visible).toBe(false)
  })

  it('agarrar de novo enquanto ela espera: some na hora, para não mostrar o quadro do voo anterior', () => {
    const view = grabAndDraw()
    from(widget, 'buddy:home', 2, null)
    expect(view.visible).toBe(true)
    from(widget, 'buddy:grab', GRAB)
    expect(view.visible).toBe(false)
    // A espera do voo anterior não esconde a deste.
    pass(100)
    expect([view.visible, view.opacity]).toEqual([true, 0])
  })

  it('a janelinha fechada por fora devolve o boneco, e o próximo voo abre outra', () => {
    grabAndDraw().destroy()
    pass(100)
    expect(away()).toEqual(['2 fora', '2 voltou'])
    expect(scans).toEqual([true, false])
    grabAndDraw()
    expect(views()).toHaveLength(2)
    expect(away()).toEqual(['2 fora', '2 voltou', '2 fora'])
  })

  it('solto antes de a janelinha carregar: aparece no meio do voo', () => {
    from(widget, 'buddy:grab', GRAB)
    from(widget, 'buddy:throw', 2)
    pass(1_000)
    const [view] = views()
    expect([view.visible, away()]).toEqual([false, []])
    from(view, 'buddy:flight-ready')
    pass(32)
    from(view, 'buddy:flight-ready')
    expect([view.visible, away()]).toEqual([true, ['2 fora']])
  })

  it('a janelinha que nunca carrega não prende o voo: ele acaba sem esconder o boneco', () => {
    from(widget, 'buddy:grab', GRAB)
    from(widget, 'buddy:throw', 2)
    pass(30_000)
    expect([views()[0].visible, away(), scans]).toEqual([false, ['2 voltou'], [true, false]])
  })

  it('a janelinha fecha 60 s depois do voo; agarrar antes disso a mantém', () => {
    const still = { ...GRAB, still: true }
    const view = grabAndDraw(still)
    from(widget, 'buddy:throw', 2)
    expect(away()).toEqual(['2 fora', '2 voltou'])
    pass(59_000)
    from(widget, 'buddy:grab', still)
    pass(59_000)
    expect([view.destroyed, view.visible]).toEqual([false, true])
    from(widget, 'buddy:throw', 2)
    pass(59_900)
    expect(view.destroyed).toBe(false)
    pass(200)
    expect(view.destroyed).toBe(true)
    expect(views()).toHaveLength(1)
  })

  it('pedido que veio de outra página é ignorado', () => {
    const stranger = new BrowserWindow() as unknown as View
    from(stranger, 'buddy:grab', GRAB)
    expect(scans).toEqual([])

    from(widget, 'buddy:grab', GRAB)
    const view = views().at(-1)!
    from(view, 'buddy:flight-ready')
    pass(32)
    from(stranger, 'buddy:flight-ready')
    from(widget, 'buddy:flight-ready')
    expect(away()).toEqual([])
    from(view, 'buddy:flight-ready')
    from(stranger, 'buddy:home', 2, null)
    from(view, 'buddy:home', 2, null)
    from(stranger, 'buddy:throw', 2)
    pass(5_000)
    // Continua na mão.
    expect(away()).toEqual(['2 fora'])
    expect(view.bounds.y + view.bounds.height).toBe(372)
  })

  it('pedido de agarrar inválido: responde que ele voltou, mas com ele no ar não vai nada', () => {
    from(widget, 'buddy:grab', { ...GRAB, size: 0 })
    expect([away(), scans, views()]).toEqual([['2 voltou'], [], []])
    grabAndDraw()
    from(widget, 'buddy:grab', { ...GRAB, size: 0 })
    expect(away()).toEqual(['2 voltou', '2 fora'])
  })

  it.each([undefined, null, 'x', 1.5, -1, 99])('slot inválido (%s) é ignorado em todos os canais', (slot) => {
    from(widget, 'buddy:grab', { ...GRAB, slot })
    expect([away(), scans, views()]).toEqual([[], [], []])
    grabAndDraw()
    from(widget, 'buddy:throw', slot)
    from(widget, 'buddy:home', slot, null)
    pass(5_000)
    // Continua na mão.
    expect(away()).toEqual(['2 fora'])
  })

  it('agarrar de novo o mesmo durante o voo dele é ignorado', () => {
    const view = grabAndDraw()
    from(widget, 'buddy:throw', 2)
    pass(500)
    from(widget, 'buddy:grab', GRAB)
    pass(30_000)
    expect([away(), scans, views()]).toEqual([['2 fora', '2 voltou'], [true, false], [view]])
  })

  it('outro pode ser agarrado e jogado com o primeiro no ar: cada um tem a janelinha dele e volta sozinho', () => {
    const first = grabAndDraw()
    from(widget, 'buddy:throw', 2)
    pass(500)
    const second = grabAndDraw({ ...GRAB, slot: 1, x: 300 })
    expect(second).not.toBe(first)
    expect(away()).toEqual(['2 fora', '1 fora'])
    // O primeiro continua a volta com o segundo na mão, que não chega nunca.
    pass(30_000)
    expect(away()).toEqual(['2 fora', '1 fora', '2 voltou'])
    from(widget, 'buddy:throw', 1)
    pass(30_000)
    expect(away()).toEqual(['2 fora', '1 fora', '2 voltou', '1 voltou'])
    expect([first.visible, second.visible]).toEqual([false, false])
    expect([slotsOf(first), slotsOf(second)]).toEqual([[2], [1]])
  })

  it('a leitura das janelas só desliga quando o último volta', () => {
    grabAndDraw()
    grabAndDraw({ ...GRAB, slot: 1 })
    from(widget, 'buddy:home', 2, null)
    expect(scans.at(-1)).toBe(true)
    from(widget, 'buddy:home', 1, null)
    expect(scans.filter((on) => !on)).toEqual([false])
    expect(scans.at(-1)).toBe(false)
  })

  it('quem é agarrado com a leitura já ligada usa as janelas já lidas: uma linha nova só vem quando algo muda', () => {
    grabAndDraw()
    control.windows([{ x: 200, y: 850, w: 1000, h: 150 }])
    const second = grabAndDraw({ ...GRAB, slot: 1 })
    expect(scans).toEqual([true])
    from(widget, 'buddy:throw', 1)
    pass(2_000)
    expect(second.bounds.y + second.bounds.height).toBe(850)
  })

  it('as janelas lidas num voo não servem para o seguinte: podem ter mudado com a leitura desligada', () => {
    const view = grabAndDraw()
    control.windows([{ x: 200, y: 850, w: 1000, h: 150 }])
    from(widget, 'buddy:home', 2, null)
    grabAndDraw()
    from(widget, 'buddy:throw', 2)
    pass(2_000)
    expect(view.bounds.y + view.bounds.height).toBe(1032)
  })

  it('a janelinha de um fechada por fora não acaba com o voo do outro', () => {
    const first = grabAndDraw()
    const second = grabAndDraw({ ...GRAB, slot: 1 })
    first.destroy()
    pass(100)
    expect(away()).toEqual(['2 fora', '1 fora', '2 voltou'])
    expect([second.visible, scans.at(-1)]).toEqual([true, true])
  })

  it('o Claude precisa de atenção com dois no ar: só o dele volta correndo', () => {
    grabAndDraw()
    grabAndDraw({ ...GRAB, slot: 1 })
    from(widget, 'buddy:throw', 2)
    from(widget, 'buddy:throw', 1)
    control.crew([{ slot: 1, state: 'waving' }, { slot: 2, state: 'idle' }])
    pass(1_000)
    expect(away()).toEqual(['2 fora', '1 fora', '1 voltou'])
  })

  it('o widget sumiu com dois fora: os dois voos acabam', () => {
    grabAndDraw()
    grabAndDraw({ ...GRAB, slot: 1 })
    widget.webContents.emit('did-start-loading')
    expect(away().slice(2)).toEqual(['2 voltou', '1 voltou'])
    expect(scans.at(-1)).toBe(false)
  })

  it('o Claude precisa de atenção com ele na mão: continua na mão e, solto, pula direto para o lugar', () => {
    grabAndDraw()
    control.crew([{ slot: 2, state: 'waving' }])
    pass(5_000)
    expect(away()).toEqual(['2 fora'])
    from(widget, 'buddy:throw', 2)
    pass(1_000)
    expect(away()).toEqual(['2 fora', '2 voltou'])
  })

  it('a tela foi bloqueada com ele na mão: o voo acaba, porque o soltar não chega', () => {
    const view = grabAndDraw()
    powerMonitor.emit('lock-screen')
    expect([away(), scans]).toEqual([['2 fora', '2 voltou'], [true, false]])
    pass(50)
    expect(view.visible).toBe(false)
  })

  it('monitores de escalas diferentes: a maximizada encostada no vizinho esconde o topo da janela de trás', () => {
    const view = grabAndDraw()
    from(widget, 'buddy:throw', 2)
    const behind = { x: 200, y: 850, w: 1000, h: 150 }
    control.windows([{ x: 0, y: 0, w: 1920, h: 1032 }, behind])
    pass(2_000)
    expect(view.bounds.y + view.bounds.height).toBe(1032)
  })

  it('cai no topo da janela solta', () => {
    const view = grabAndDraw()
    from(widget, 'buddy:throw', 2)
    control.windows([{ x: 200, y: 850, w: 1000, h: 150 }])
    pass(2_000)
    expect(view.bounds.y + view.bounds.height).toBe(850)
  })
})
