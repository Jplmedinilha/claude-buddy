// Os bonecos jogados pela tela, do lado do main: ouve o widget (agarrar, soltar, onde é o lugar de cada um), avança a
// simulação (`shared/flight.ts`) e move a janelinha transparente que desenha cada um. O intervalo e a leitura das janelas
// só existem enquanto algum está fora do lugar.
import { ipcMain, powerMonitor, screen, type BrowserWindow } from 'electron'
import {
  Flight,
  flightBounds,
  heldFeet,
  parseGrab,
  parsePoint,
  parseSlot,
  roofsOf,
  type Away,
  type FlightLook,
  type Grab,
  type Land,
  type Roof
} from '../shared/flight'
import type { Rect } from '../shared/layout'
import type { CrewMember } from '../shared/types'
import { toBounds, toRect } from './placement'
import { createFlightWindow } from './window'

const STEP_MS = 16
/** No fim do voo, o widget leva uns dois quadros para mostrar o boneco: sem essa espera, ele piscaria. */
const HIDE_MS = 50
/** Sem ninguém voando por tanto tempo, a janelinha fecha. */
const CLOSE_MS = 60_000

/** Um arremesso em andamento, de agarrar até voltar. */
interface Toss {
  grab: Grab
  flight: Flight
  held: boolean
  timer: ReturnType<typeof setInterval>
  /** O último desenho pedido à janelinha. */
  look: FlightLook | null
  /** A janelinha já o desenhou e o widget já o escondeu. Até lá, quem aparece é o boneco do widget. */
  away: boolean
}

export interface FlightControl {
  /** As janelas abertas, em pixels de tela, da frente para trás. */
  windows(rects: Rect[]): void
  crew(members: readonly CrewMember[]): void
  /** O app vai fechar: acabam os voos e as janelinhas fecham. */
  stop(): void
}

const landOf = ({ bounds, workArea }: Electron.Display): Land => ({ ...toRect(bounds), ground: workArea.y + workArea.height })

const landsNow = (): Land[] => screen.getAllDisplays().map(landOf)

/** O que os voos têm em comum. */
interface Sky {
  win: BrowserWindow
  /** Os telhados da última leitura. Vazio com todos no lugar: nada do que foi lido fica guardado. */
  roofs: Roof[]
  isWaving(slot: number): boolean
  /** Um voo começou ou acabou. */
  changed(): void
}

/** O voo de um boneco e a janelinha que o desenha. Cada slot tem o seu: um pode ser jogado com o outro ainda voltando. */
function createFlyer(slot: number, sky: Sky) {
  const { win } = sky
  let toss: Toss | null = null
  let view: BrowserWindow | null = null
  /** A página da janelinha já assinou os canais. */
  let loaded = false
  let hideTimer: ReturnType<typeof setTimeout> | undefined
  let closeTimer: ReturnType<typeof setTimeout> | undefined

  const sendAway = (out: boolean): void => {
    if (!win.isDestroyed()) win.webContents.send('buddy:away', { slot, out } satisfies Away)
  }

  const hideView = (): void => {
    clearTimeout(hideTimer)
    view?.hide()
  }

  /** O único fim do voo, chegando em casa ou não: para tudo e devolve o boneco ao widget. */
  const finish = (): void => {
    if (!toss) return
    clearInterval(toss.timer)
    toss = null
    sky.changed()
    sendAway(false)
    hideTimer = setTimeout(hideView, HIDE_MS)
    closeTimer = setTimeout(closeView, CLOSE_MS)
  }

  const closeView = (): void => {
    clearTimeout(hideTimer)
    clearTimeout(closeTimer)
    const old = view
    view = null
    loaded = false
    old?.destroy()
  }

  const stop = (): void => {
    finish()
    closeView()
  }

  const openView = (): void => {
    clearTimeout(closeTimer)
    // O voo anterior acabou de acabar: ela ainda mostra o último quadro dele.
    hideView()
    if (view) return
    const opened = createFlightWindow()
    view = opened
    // A página caiu ou fecharam a janelinha por fora: ele ficaria invisível até o fim do voo. O próximo arremesso abre outra.
    opened.webContents.on('render-process-gone', stop)
    opened.on('closed', () => {
      // No `closeView`, `view` já é outra coisa: só resta o fechamento por fora.
      if (view !== opened) return
      view = null
      loaded = false
      finish()
    })
  }

  const hurryIfWaving = (): void => {
    if (toss && sky.isWaving(slot)) toss.flight.hurry(performance.now())
  }

  const hold = ({ flight, grab }: Toss, now: number): void => {
    const cursor = screen.getCursorScreenPoint()
    flight.hold(heldFeet(cursor, grab.size, landOf(screen.getDisplayNearestPoint(cursor))), now)
  }

  const homeOf = ({ x, y }: Grab): { x: number; y: number } => {
    const [wx, wy] = win.getPosition()
    return { x: wx + x, y: wy + y }
  }

  const step = (t: Toss): void => {
    const now = performance.now()
    t.flight.setHome(homeOf(t.grab))
    if (t.held) hold(t, now)
    const pose = t.flight.step(now)
    if (pose.done) return finish()
    // A janelinha ainda está carregando: o voo segue, e ela aparece onde ele estiver.
    if (!view || !loaded) return
    // Posição e tamanho a cada quadro: entre monitores de escalas diferentes, o Windows recalcula o tamanho.
    view.setBounds(toBounds(flightBounds(pose, t.grab.size)))
    if (t.look?.anim !== pose.anim || t.look.flip !== pose.flip) {
      t.look = { slot, size: t.grab.size, anim: pose.anim, flip: pose.flip, costume: t.grab.costume }
      view.webContents.send('buddy:flight', t.look)
    }
    if (view.isVisible()) return
    // Escondida, a página não desenha. Aparece transparente, para não mostrar o quadro do voo anterior.
    view.setOpacity(0)
    view.showInactive()
    view.moveTop()
  }

  return {
    get flying(): boolean {
      return toss !== null
    },

    grab(raw: unknown): void {
      if (toss) return
      const grab = parseGrab(raw)
      // O widget já conta com ele na mão: sem a resposta, não o agarraria mais.
      if (!grab) return sendAway(false)
      const t: Toss = {
        grab,
        flight: new Flight(landsNow(), homeOf(grab), performance.now()),
        held: true,
        timer: setInterval(() => step(t), STEP_MS),
        look: null,
        away: false
      }
      // Com outro já no ar, a leitura não repete o que não mudou: ele começa com o que se sabe.
      t.flight.setRoofs(sky.roofs)
      toss = t
      openView()
      sky.changed()
      hurryIfWaving()
    },

    release(): void {
      if (!toss?.held) return
      if (toss.grab.still) return finish()
      const now = performance.now()
      hold(toss, now)
      toss.held = false
      toss.flight.release(now)
    },

    home(raw: unknown): void {
      if (!toss) return
      if (raw === null) return finish()
      Object.assign(toss.grab, parsePoint(raw))
    },

    /** `flight-ready` de alguma janelinha: só interessa a desta. */
    ready(sender: Electron.WebContents): void {
      if (!view || sender !== view.webContents) return
      if (!loaded) {
        loaded = true
        return
      }
      if (!toss?.look || toss.away) return
      toss.away = true
      view.setOpacity(win.getOpacity())
      sendAway(true)
    },

    roofsChanged(): void {
      toss?.flight.setRoofs(sky.roofs)
    },

    hurryIfWaving,
    finish,
    stop
  }
}

/** Liga os canais do voo. `watchWindows` liga e desliga a leitura da posição das janelas. */
export function createFlightControl({ win, watchWindows }: { win: BrowserWindow; watchWindows(on: boolean): void }): FlightControl {
  const flyers = new Map<number, ReturnType<typeof createFlyer>>()
  let members: readonly CrewMember[] = []
  let watching = false

  const sky: Sky = {
    win,
    roofs: [],
    isWaving: (slot) => members.some((m) => m.slot === slot && m.state === 'waving'),
    changed: () => {
      const on = [...flyers.values()].some((f) => f.flying)
      if (on === watching) return
      watching = on
      if (!on) sky.roofs = []
      watchWindows(on)
    }
  }

  const finishAll = (): void => flyers.forEach((f) => f.finish())
  const stop = (): void => flyers.forEach((f) => f.stop())

  const fromWidget = (e: Electron.IpcMainEvent): boolean => !win.isDestroyed() && e.sender === win.webContents

  ipcMain.on('buddy:grab', (e, raw: unknown) => {
    const slot = parseSlot((raw as { slot?: unknown } | null | undefined)?.slot)
    if (!fromWidget(e) || slot === null) return
    let flyer = flyers.get(slot)
    if (!flyer) flyers.set(slot, (flyer = createFlyer(slot, sky)))
    flyer.grab(raw)
  })

  /** O boneco de um pedido do widget, se ele já foi jogado alguma vez. */
  const flyerOf = (e: Electron.IpcMainEvent, raw: unknown): ReturnType<typeof createFlyer> | undefined => {
    const slot = parseSlot(raw)
    return fromWidget(e) && slot !== null ? flyers.get(slot) : undefined
  }

  ipcMain.on('buddy:throw', (e, slot: unknown) => flyerOf(e, slot)?.release())
  ipcMain.on('buddy:home', (e, slot: unknown, raw: unknown) => flyerOf(e, slot)?.home(raw))
  ipcMain.on('buddy:flight-ready', (e) => flyers.forEach((f) => f.ready(e.sender)))

  win.on('hide', finishAll)
  win.on('closed', stop)
  // A página do widget caiu ou recarregou: a nova não sabe do voo, e ninguém mais os soltaria.
  win.webContents.on('render-process-gone', finishAll)
  win.webContents.on('did-start-loading', finishAll)
  // Com a tela bloqueada, o widget não fica sabendo que ele foi solto.
  powerMonitor.on('lock-screen', finishAll)
  // Os monitores do voo são os do começo dele.
  screen.on('display-added', finishAll)
  screen.on('display-removed', finishAll)
  screen.on('display-metrics-changed', finishAll)

  return {
    windows: (rects) => {
      if (!watching) return
      // O retângulo inteiro pela escala de um monitor só: o canto de baixo de uma maximizada já cai no monitor vizinho.
      sky.roofs = roofsOf(rects.map((r) => toRect(screen.screenToDipRect(null, toBounds(r)))), landsNow())
      flyers.forEach((f) => f.roofsChanged())
    },
    crew: (next) => {
      members = next
      flyers.forEach((f) => f.hurryIfWaving())
    },
    stop
  }
}
