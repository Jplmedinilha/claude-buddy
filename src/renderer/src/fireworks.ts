import type { Rect } from '../../shared/layout'
import type { ShowLevel } from '../../shared/workday'
import { colorOfKey } from './sprites/draw'
import { PARTY_COLORS } from './sprites/party'

/**
 * Os fogos de artifício dos marcos do expediente. Simulação pura (o tempo e o sorteio chegam de fora): foguetes sobem da
 * borda de cima do card e estouram em faíscas com gravidade, que apagam em 3 níveis fixos de cor. Um teto de partículas
 * vivas por show: com ele cheio, o próximo foguete espera, então o custo máximo de desenho é conhecido.
 */

export interface ShowSpec {
  level: ShowLevel
  /** Quanto dura (os foguetes param; o show acaba quando a última faísca apaga). */
  ms: number
  /** Sexta-feira: o \`finale\` solta 1,5× mais foguetes (com o mesmo teto) nas cores do chapéu de festa. */
  friday: boolean
}

/** Foguetes por segundo e o teto de partículas vivas de cada show. */
export const INTENSITY: Record<ShowLevel, { rate: number; cap: number }> = {
  small: { rate: 0.7, cap: 80 },
  medium: { rate: 1.5, cap: 160 },
  big: { rate: 3, cap: 280 },
  finale: { rate: 5, cap: 400 }
}
/** Nos últimos 10 s do \`finale\`, cada lançamento solta 3 foguetes de uma vez. */
export const FINALE_BURST_MS = 10_000
const BURST = 3

const SPARKS: [number, number] = [20, 40]
/** Vida de uma faísca (≈ 1,2 s). */
const SPARK_LIFE_MS: [number, number] = [1_000, 1_400]
/** Em pixels de arte por segundo (e por segundo²). */
const SPARK_SPEED: [number, number] = [10, 26]
const GRAVITY = 20
const ROCKET_MS: [number, number] = [700, 1_100]
/** O estouro fica pelo menos isso abaixo do topo da janela: a faísca mais rápida para de subir antes de chegar lá. */
const TOP_MARGIN_ART = Math.ceil((SPARK_SPEED[1] * SPARK_SPEED[1]) / (2 * GRAVITY)) + 2
/** E pelo menos isso acima da borda do card. */
const ABOVE_CARD_ART = 10

/** As cores dos fogos: da paleta dos sprites, nunca o corpo dos bonecos (\`o\`/\`O\`) nem o LED da webcam (\`r\`). */
export const FIREWORK_KEYS = ['s', 'e', 'u', 'i', 'w', 'p', 'v', 'h'] as const

/** 3 níveis fixos de cada cor (cheia, média, quase apagada), misturando com o escuro do card. */
function shades(hex: string): [string, string, string] {
  const rgb = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16))
  const mix = (k: number): string =>
    `#${rgb.map((c, i) => Math.round(c * (1 - k) + [31, 30, 29][i] * k).toString(16).padStart(2, '0')).join('')}`
  return [hex, mix(0.4), mix(0.7)]
}
const SHADES = new Map<string, [string, string, string]>(FIREWORK_KEYS.map((k) => [k, shades(colorOfKey(k))]))

export interface Particle {
  /** Em pixels de arte, na janela. */
  x: number
  y: number
  vx: number
  vy: number
  born: number
  life: number
  key: string
  rocket: boolean
  /** Foguete: onde estoura. */
  apexY?: number
}

export interface FireworksOptions {
  /** A janela do widget, em pixels CSS. */
  width: number
  height: number
  /** O card: os foguetes saem da borda de cima dele. */
  card: Rect
  /** Pixels CSS por pixel de arte. */
  unit: number
  rng?: () => number
}

export class FireworksSim {
  private readonly parts: Particle[] = []
  private readonly rng: () => number
  private readonly unit: number
  private readonly card: Rect
  private start = 0
  private last = 0
  private owed = 0
  private spec: ShowSpec | null = null
  /** O maior número de partículas vivas visto (para os testes do teto). */
  peak = 0

  constructor({ card, unit, rng = Math.random }: FireworksOptions) {
    this.card = card
    this.unit = unit
    this.rng = rng
  }

  begin(spec: ShowSpec, now: number): void {
    this.spec = spec
    this.start = this.last = now
    this.owed = 1 // o primeiro foguete sai na hora
  }

  get particles(): readonly Particle[] {
    return this.parts
  }

  /** Acabou o tempo e a última faísca apagou. */
  done(now: number): boolean {
    return !this.spec || (now - this.start >= this.spec.ms && this.parts.length === 0)
  }

  /** O teto deste show. */
  get cap(): number {
    return this.spec ? INTENSITY[this.spec.level].cap : 0
  }

  /** Avança até \`now\`: física, estouros, faíscas que apagam e foguetes novos (se o teto deixar). */
  step(now: number): void {
    const spec = this.spec
    if (!spec) return
    // Janela escondida ou PC dormindo: não simula um salto enorme de uma vez.
    const dt = Math.min(100, Math.max(0, now - this.last)) / 1000
    this.last = now
    for (let i = this.parts.length - 1; i >= 0; i--) {
      const p = this.parts[i]
      p.x += p.vx * dt
      p.y += p.vy * dt
      if (p.rocket) {
        if (p.y <= p.apexY!) {
          this.parts.splice(i, 1)
          this.explode(p, now)
        }
        continue
      }
      p.vy += GRAVITY * dt
      if (now - p.born >= p.life) this.parts.splice(i, 1)
    }
    const elapsed = now - this.start
    if (elapsed >= spec.ms) return
    const { rate } = INTENSITY[spec.level]
    this.owed += rate * (spec.friday && spec.level === 'finale' ? 1.5 : 1) * dt
    const burst = spec.level === 'finale' && elapsed >= spec.ms - FINALE_BURST_MS ? BURST : 1
    while (this.owed >= 1) {
      // Teto cheio: o foguete espera (a dívida fica, mas não acumula além de um lançamento).
      if (!this.room()) {
        this.owed = Math.min(this.owed, 1)
        break
      }
      this.owed -= 1
      for (let i = 0; i < burst && this.room(); i++) this.launch(now)
    }
    this.peak = Math.max(this.peak, this.parts.length)
  }

  /** Cabe mais um foguete? Cada foguete no ar reserva as faíscas do estouro dele, então o teto nunca passa. */
  private room(): boolean {
    let live = 0
    for (const p of this.parts) live += p.rocket ? 1 + SPARKS[1] : 1
    return live + 1 + SPARKS[1] <= this.cap
  }

  private between([a, b]: [number, number]): number {
    return a + this.rng() * (b - a)
  }

  private colors(): readonly string[] {
    return this.spec?.friday && this.spec.level === 'finale' ? PARTY_COLORS : FIREWORK_KEYS
  }

  private launch(now: number): void {
    const u = this.unit
    const { card } = this
    const x = (card.x + 8 + this.rng() * Math.max(0, card.w - 16)) / u
    const y = card.y / u
    const top = TOP_MARGIN_ART
    const low = Math.max(top, y - ABOVE_CARD_ART)
    const apexY = top + this.rng() * Math.max(0, low - top)
    const ms = this.between(ROCKET_MS)
    const colors = this.colors()
    this.parts.push({
      x,
      y,
      vx: (this.rng() - 0.5) * 4,
      vy: -((y - apexY) / ms) * 1000,
      born: now,
      life: ms,
      key: colors[Math.floor(this.rng() * colors.length)],
      rocket: true,
      apexY
    })
  }

  private explode(r: Particle, now: number): void {
    const n = Math.round(this.between(SPARKS))
    const colors = this.colors()
    // Duas cores por estouro, no máximo: fica mais bonito que um confete.
    const keys = [r.key, colors[Math.floor(this.rng() * colors.length)]]
    for (let i = 0; i < n; i++) {
      const angle = this.rng() * Math.PI * 2
      const speed = this.between(SPARK_SPEED)
      this.parts.push({
        x: r.x,
        y: r.apexY!,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        born: now,
        life: this.between(SPARK_LIFE_MS),
        key: keys[i % 2],
        rocket: false
      })
    }
  }
}

/** A cor de uma partícula agora: cheia, média ou quase apagada, pela idade. */
export function particleColor(p: Particle, now: number): string {
  const s = SHADES.get(p.key) ?? shades(colorOfKey(p.key))
  if (p.rocket) return s[0]
  const age = (now - p.born) / p.life
  return age < 0.45 ? s[0] : age < 0.75 ? s[1] : s[2]
}
