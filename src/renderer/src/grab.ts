import { useEffect, useRef, useState, type PointerEvent } from 'react'
import type { FestiveKind } from '../../shared/festive'
import type { Away, Point } from '../../shared/flight'
import type { BuddyApi } from '../../shared/types'

/** Apertar e mover tanto assim (pixels CSS) agarra o boneco; menos que isso é um clique com a mão tremida. */
export const GRAB_PX = 4

/** Um aperto na área do boneco: clique ou arremesso. */
export class GrabTrack {
  private from: Point | null = null
  private grabbed = false

  /** O botão está apertado. */
  get pressed(): boolean {
    return this.from !== null
  }

  down(p: Point): void {
    this.from = p
    this.grabbed = false
  }

  /** `true` uma vez só por aperto: ao chegar a `GRAB_PX` do começo. */
  move(p: Point): boolean {
    if (!this.from || this.grabbed) return false
    this.grabbed = Math.hypot(p.x - this.from.x, p.y - this.from.y) >= GRAB_PX
    return this.grabbed
  }

  /** O que o aperto foi. `null` = já tinha soltado. */
  up(): 'click' | 'throw' | null {
    if (!this.from) return null
    this.from = null
    return this.grabbed ? 'throw' : 'click'
  }
}

/** Onde o boneco está, na janela: os pés e o canto de cima à esquerda da caixa. */
interface Place {
  feet: Point
  box: Point
}

interface GrabOptions {
  slot: number
  /** Está fora do lugar: a área some. */
  away: boolean
  /** Lado do quadro desenhado (pixels CSS). */
  size: number
  /** A roupa da festa que ele veste agora. */
  costume: FestiveKind | null
  /** Movimento reduzido: ao soltar, ele reaparece no lugar. */
  still: () => boolean
  onClick: () => void
  onGrab: () => void
}

/** As regras do mouse na área de um boneco, sem DOM. Quem fala com o navegador é o `useGrab`. */
export class BuddyGrab {
  private readonly track = new GrabTrack()
  private hovered = false
  /** Este aperto agarrou o boneco. Puxar quem ainda está voltando é recusado: soltar não arremessa nada. */
  private holding = false
  private feet: Point | null = null
  /** Os últimos pés que o main recebeu. */
  private sent: Point | null = null

  constructor(
    private readonly port: Pick<BuddyApi, 'grab' | 'throwBuddy' | 'buddyHome' | 'setInteractive'>,
    /** Quem o main está levando (veja `carried`). */
    private readonly carried: Set<number>,
    public options: GrabOptions
  ) {}

  enter(): void {
    this.hovered = true
    this.port.setInteractive(true)
  }

  /** O mouse saiu, ou a área sumiu debaixo dele: sem isso, a janela ficaria segurando o mouse. */
  freeMouse(): void {
    if (!this.hovered) return
    this.hovered = false
    this.port.setInteractive(false)
  }

  press(p: Point): void {
    // Um segundo ponteiro (dedo, caneta): sem soltar o primeiro, o boneco ficaria preso ao cursor.
    if (this.track.pressed) this.release(false)
    this.track.down(p)
  }

  move(p: Point): void {
    const { slot, size, costume, still, onGrab } = this.options
    if (!this.track.move(p) || this.carried.has(slot) || !this.feet) return
    this.carried.add(slot)
    this.holding = true
    this.sent = this.feet
    this.port.grab({ slot, size, ...this.feet, still: still(), costume })
    onGrab()
  }

  /** Todo fim de aperto passa por aqui. Só o `pointerup` (`clicked`) pode ser um clique: os outros são interrupções. */
  release(clicked: boolean): void {
    const { slot, onClick } = this.options
    const held = this.holding
    this.holding = false
    if (held && this.carried.has(slot)) this.port.throwBuddy(slot)
    if (this.track.up() === 'click' && clicked) onClick()
  }

  /**
   * A cada quadro: conta ao main onde é o lugar dele e devolve onde fica a área (`null` = escondida). `place` nulo = ele
   * não tem mais lugar na janela: o voo acaba.
   */
  frame(place: Place | null, walking: boolean): Point | null {
    const { slot, away } = this.options
    const feet = place?.feet ?? null
    const sent = this.sent
    this.feet = feet
    if (this.carried.has(slot) && sent && (!feet || Math.hypot(feet.x - sent.x, feet.y - sent.y) >= 1)) {
      this.sent = feet
      this.port.buddyHome(slot, feet)
    }
    // Na mão, ela fica nem que ele ande ou já esteja fora: sem ela, a captura do mouse se perderia.
    // Andando, some: o mouse parado não pode ficar preso nela.
    if (place && (this.track.pressed || (!walking && !away))) return place.box
    this.freeMouse()
    return null
  }

  /** O React tirou a área do lugar (reação ao clique desligada, click-through ligado): nenhum evento avisa. */
  disable(): void {
    this.release(false)
    this.freeMouse()
  }

  /** Ele saiu do widget: o voo dele acaba. */
  unmount(): void {
    const { slot } = this.options
    if (this.carried.has(slot)) this.port.buddyHome(slot, null)
    this.freeMouse()
  }
}

/**
 * Os bonecos que o main está levando, de agarrar até o fim do voo. O `away` não serve para isso: ele só chega quando a
 * janelinha aparece (~0,4 s), e até lá o mesmo boneco poderia ser agarrado de novo.
 */
const carried = new Set<number>()

/** Quem está fora depois do aviso do main. Sem mudança, devolve o mesmo conjunto, para o React não redesenhar. */
export function withAway(now: ReadonlySet<number>, { slot, out }: Away): ReadonlySet<number> {
  if (now.has(slot) === out) return now
  const next = new Set(now)
  if (out) next.add(slot)
  else next.delete(slot)
  return next
}

/** Quem está fora do lugar, e por isso invisível no widget. */
export function useAway(): ReadonlySet<number> {
  const [away, setAway] = useState<ReadonlySet<number>>(() => new Set())
  useEffect(
    () =>
      window.buddy.onAway((change) => {
        if (!change.out) carried.delete(change.slot)
        setAway((now) => withAway(now, change))
      }),
    []
  )
  return away
}

interface UseGrabOptions extends Omit<GrabOptions, 'still'> {
  /** A área existe (reação ao clique ligada, click-through desligado). */
  clickable: boolean
  forceMotion: boolean
}

/**
 * O mouse na área de um boneco: clicar, segurar e soltar. Espalhe `area` no elemento clicável, ponha `boxRef` na caixa
 * que o leva até o boneco e chame `frame` a cada quadro: ele move a caixa, esconde a área e conta ao main onde é o lugar
 * do boneco.
 */
export function useGrab({ clickable, forceMotion, ...rest }: UseGrabOptions) {
  const boxRef = useRef<HTMLDivElement>(null)
  const still = (): boolean => window.matchMedia('(prefers-reduced-motion: reduce)').matches && !forceMotion
  const options: GrabOptions = { ...rest, still }

  const [api] = useState(() => {
    const grab = new BuddyGrab(window.buddy, carried, options)
    let drawn: { el: HTMLElement; transform: string } | null = null

    const frame = (place: Place | null, walking: boolean): void => {
      const shown = grab.frame(place, walking)
      const el = boxRef.current
      if (!el) return
      const transform = shown ? `translate(${shown.x}px, ${shown.y}px)` : ''
      // A reação ao clique foi desligada e ligada de novo: a caixa é outra.
      if (drawn?.el === el && drawn.transform === transform) return
      drawn = { el, transform }
      el.style.display = shown ? '' : 'none'
      el.style.transform = transform
    }

    const area = {
      onPointerEnter: (): void => grab.enter(),
      onPointerLeave: (): void => grab.freeMouse(),
      onPointerDown: (e: PointerEvent<HTMLElement>): void => {
        if (e.button !== 0) return
        e.currentTarget.setPointerCapture(e.pointerId)
        grab.press({ x: e.clientX, y: e.clientY })
      },
      onPointerMove: (e: PointerEvent<HTMLElement>): void => grab.move({ x: e.clientX, y: e.clientY }),
      onPointerUp: (): void => grab.release(true),
      onPointerCancel: (): void => grab.release(false),
      onLostPointerCapture: (): void => grab.release(false)
    }

    return { grab, area, frame }
  })
  const { grab, area, frame } = api
  grab.options = options

  useEffect(() => {
    if (!clickable) grab.disable()
  }, [grab, clickable])

  useEffect(() => () => grab.unmount(), [grab])

  return { area, boxRef, frame }
}
