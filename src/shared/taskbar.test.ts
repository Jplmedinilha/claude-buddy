import { describe, expect, it } from 'vitest'
import { ART_SIZE } from './layout'
import {
  chooseDisplay,
  DEFAULT_TASKBAR_H,
  displayChoices,
  dragStrip,
  findTaskbar,
  parseFullscreenLine,
  PILL_PAD,
  PILL_W,
  pillRight,
  ROOF_ART,
  slotX,
  stripBounds,
  stripLayout,
  stripSize,
  TRAY_GAP,
  TRAY_GUESS,
  trayEdge,
  type TaskbarRect
} from './taskbar'

const SCREEN = { x: 0, y: 0, w: 1536, h: 864 }
const SCALES = [1, 1.25, 1.5, 1.75, 2, 2.25, 2.5, 3]
/** Um número que deveria ser pixel inteiro de tela (com folga de arredondamento de ponto flutuante). */
const whole = (n: number): boolean => Math.abs(n - Math.round(n)) < 1e-6

describe('findTaskbar', () => {
  it('acha a barra embaixo pela área reservada', () => {
    expect(findTaskbar(SCREEN, { x: 0, y: 0, w: 1536, h: 816 })).toEqual({ x: 0, y: 816, w: 1536, h: 48, reserved: true, top: false })
  })

  it('acha a barra em cima (Windows 10)', () => {
    expect(findTaskbar(SCREEN, { x: 0, y: 40, w: 1536, h: 824 })).toEqual({ x: 0, y: 0, w: 1536, h: 40, reserved: true, top: true })
  })

  it('num segundo monitor, usa as coordenadas dele', () => {
    const second = { x: 1536, y: -200, w: 1920, h: 1080 }
    expect(findTaskbar(second, { x: 1536, y: -200, w: 1920, h: 1032 })).toEqual({ x: 1536, y: 832, w: 1920, h: 48, reserved: true, top: false })
  })

  it('oculta automaticamente (sem área reservada): borda de baixo, altura padrão', () => {
    expect(findTaskbar(SCREEN, SCREEN)).toEqual({ x: 0, y: 864 - DEFAULT_TASKBAR_H, w: 1536, h: DEFAULT_TASKBAR_H, reserved: false, top: false })
  })

  it('na vertical (Windows 10): borda de baixo, altura padrão', () => {
    const left = findTaskbar(SCREEN, { x: 62, y: 0, w: 1474, h: 864 })
    const right = findTaskbar(SCREEN, { x: 0, y: 0, w: 1474, h: 864 })
    for (const tb of [left, right]) expect(tb).toEqual({ x: 0, y: 816, w: 1536, h: 48, reserved: false, top: false })
  })
})

describe('stripLayout', () => {
  it('escala inteira: 1 em 100% e 125%, 2 de 150% a 200%, 3 em 250%', () => {
    const unit = (scale: number): number => stripLayout(48, scale, true).unit
    expect([1, 1.25, 1.5, 1.75, 2, 2.5].map(unit)).toEqual([1, 1, 2, 2, 2, 3])
  })

  it('o boneco cabe na altura da barra, com folga, e cai em pixel inteiro de tela, dos dois lados', () => {
    for (const h of [40, 48, 60]) {
      for (const scale of SCALES) {
        for (const roof of [true, false]) {
          const l = stripLayout(h, scale, true, roof)
          expect(l.unit).toBeGreaterThan(0)
          expect(l.slotTop).toBeGreaterThan(l.lift)
          expect(l.slotTop + l.slot).toBeLessThan(l.lift + h)
          expect(whole(l.slot * scale) && whole((l.slotTop - l.lift) * scale)).toBe(true)
          for (let i = 0; i < l.perSide; i++) {
            expect(whole(slotX(l, i) * scale)).toBe(true)
            expect(whole(slotX(l, i, true) * scale)).toBe(true)
          }
        }
      }
    }
  })

  it.each([1, 3, 6])('os bonecos não se encostam, não encostam na pílula e não saem da faixa (máximo %i)', (max) => {
    for (const scale of SCALES) {
      const l = stripLayout(48, scale, true, true, max)
      expect(l.perSide).toBe(max)
      const left = Array.from({ length: max }, (_, i) => slotX(l, i))
      const right = Array.from({ length: max }, (_, i) => slotX(l, i, true))
      expect(left[0] + l.slot).toBeLessThan(l.pillX)
      expect(right[0]).toBeGreaterThan(pillRight(l))
      for (let i = 1; i < max; i++) {
        expect(left[i] + l.slot).toBeLessThanOrEqual(left[i - 1] + 1e-9)
        expect(right[i]).toBeGreaterThanOrEqual(right[i - 1] + l.slot - 1e-9)
      }
      expect(Math.min(...left)).toBeGreaterThanOrEqual(-1e-9)
      expect(Math.max(...right) + l.slot).toBeLessThanOrEqual(l.width + 1e-9)
    }
  })

  it('com a barra embaixo, sobra espaço acima para andar em cima da pílula (o corpo e o fone cabem na janela)', () => {
    for (const scale of SCALES) {
      const l = stripLayout(48, scale, true)
      const u = l.unit / scale
      expect(l.pillTop).toBe(l.lift + PILL_PAD)
      // Quem pisa no topo da pílula: o que passa da linha dele (ROOF_ART) fica dentro da janela.
      expect(l.pillTop - ROOF_ART * u).toBeGreaterThanOrEqual(-1e-9)
      expect(whole(l.lift)).toBe(true)
    }
  })

  it('com a barra em cima da tela, a faixa não sobe', () => {
    expect(stripLayout(48, 1.5, true, false)).toMatchObject({ lift: 0, pillTop: PILL_PAD })
  })

  it('barra pequena demais para o boneco (30 em 100%): só a pílula', () => {
    expect(stripLayout(30, 1, true)).toMatchObject({ unit: 0, width: PILL_W, pillX: 0, lift: 0 })
  })

  it('com o boneco escondido: só a pílula', () => {
    expect(stripLayout(48, 1.5, false)).toMatchObject({ unit: 0, width: PILL_W, pillX: 0, lift: 0 })
  })

  it('em 100%, três bonecos de 32 + o espaço de cada lado da pílula', () => {
    const l = stripLayout(48, 1, true)
    expect(l).toMatchObject({ unit: 1, slot: ART_SIZE, lift: ROOF_ART - PILL_PAD, width: 2 * (3 * 32 + 6) + PILL_W })
    expect(l.slotTop - l.lift).toBe(14)
  })
})

describe('stripBounds', () => {
  const tb: TaskbarRect = { x: 100, y: 816, w: 1536, h: 48, reserved: true, top: false }
  /** Janela de 300, pílula terminando em 200, subindo 14 acima da barra. */
  const size = { width: 300, pillRight: 200, lift: 14 }

  it('sem posição salva, a janela inteira fica colada à esquerda da área de notificação, subindo acima da barra', () => {
    expect(stripBounds(tb, size, undefined, 1400)).toEqual({ x: 1400 - TRAY_GAP - 300, y: 816 - 14, w: 300, h: 48 + 14 })
  })

  it('sem saber onde está a bandeja, usa o palpite da largura dela', () => {
    expect(stripBounds(tb, size).x).toBe(100 + 1536 - TRAY_GUESS - TRAY_GAP - 300)
  })

  it('a posição salva é a borda direita da pílula, a partir da ponta esquerda da barra', () => {
    const b = stripBounds(tb, size, 640)
    expect(b.x + size.pillRight - tb.x).toBe(640)
  })

  it('a pílula fica parada quando a faixa muda de largura (bonecos escondidos)', () => {
    const full = stripSize(stripLayout(48, 1.5, true))
    const pill = stripSize(stripLayout(48, 1.5, false))
    const a = stripBounds(tb, full, 900)
    const b = stripBounds(tb, pill, 900)
    expect(a.x + full.pillRight).toBeCloseTo(b.x + pill.pillRight, 0)
    expect(b).toMatchObject({ y: 816, h: 48 })
  })

  it('nunca sai da barra, nem com uma posição salva numa tela maior', () => {
    expect(stripBounds(tb, size, 50).x).toBe(100)
    expect(stripBounds(tb, size, 5000).x).toBe(100 + 1536 - 300)
    expect(stripBounds({ ...tb, w: 150 }, size).x).toBe(100)
  })

  it('arrastando, só anda na horizontal e para na ponta; salva a borda da pílula', () => {
    expect(dragStrip(tb, size, 700)).toEqual({ bounds: { x: 700, y: 802, w: 300, h: 62 }, right: 800 })
    expect(dragStrip(tb, size, 5000).right).toBe(1536 - 300 + 200)
    expect(dragStrip(tb, size, -10).bounds.x).toBe(100)
  })
})

describe('trayEdge', () => {
  const tb: TaskbarRect = { x: 0, y: 672, w: 1280, h: 48, reserved: true, top: false }

  it('usa o ícone da bandeja quando ele está na barra (ou a setinha dos escondidos)', () => {
    expect(trayEdge(tb, { x: 970, y: 672, w: 32, h: 48 })).toBe(970)
  })

  it('ignora ícone fora da barra, sem tamanho ou ausente', () => {
    expect(trayEdge(tb, { x: 970, y: 100, w: 32, h: 48 })).toBeUndefined()
    expect(trayEdge(tb, { x: 2000, y: 672, w: 32, h: 48 })).toBeUndefined()
    expect(trayEdge(tb, { x: 0, y: 0, w: 0, h: 0 })).toBeUndefined()
    expect(trayEdge(tb, null)).toBeUndefined()
  })
})

describe('parseFullscreenLine', () => {
  it('lê o aviso de tela cheia do PowerShell', () => {
    expect(parseFullscreenLine('fullscreen 1')).toBe(true)
    expect(parseFullscreenLine('fullscreen 0\r')).toBe(false)
    expect(parseFullscreenLine('meeting 1 0')).toBeNull()
    expect(parseFullscreenLine('fullscreen 2')).toBeNull()
  })
})

describe('chooseDisplay', () => {
  const primary = { id: 1 }
  const other = { id: 2779098405 }
  const displays = [primary, other]

  it('usa o monitor escolhido enquanto ele está ligado', () => {
    expect(chooseDisplay(displays, other.id, primary)).toBe(other)
  })

  it('sem escolha, ou com o escolhido desconectado, fica no principal', () => {
    expect(chooseDisplay(displays, undefined, primary)).toBe(primary)
    expect(chooseDisplay([primary], other.id, primary)).toBe(primary)
  })
})

describe('displayChoices', () => {
  const screens = [
    { id: 10, label: ' DELL P2419H ', bounds: { x: 0, y: 0, w: 1536, h: 864 }, scaleFactor: 1.25 },
    { id: 20, label: '', bounds: { x: -1920, y: 0, w: 1920, h: 1080 }, scaleFactor: 1 }
  ]

  it('conta da esquerda para a direita e mostra a resolução em pixels de tela', () => {
    expect(displayChoices(screens, 10)).toEqual([
      { id: 20, n: 1, label: '', width: 1920, height: 1080, primary: false },
      { id: 10, n: 2, label: 'DELL P2419H', width: 1920, height: 1080, primary: true }
    ])
  })

  it('com um em cima do outro, o de cima vem primeiro', () => {
    const stacked = [
      { id: 1, label: 'baixo', bounds: { x: 0, y: 0, w: 1920, h: 1080 }, scaleFactor: 1 },
      { id: 2, label: 'cima', bounds: { x: 0, y: -1080, w: 1920, h: 1080 }, scaleFactor: 1 }
    ]
    expect(displayChoices(stacked, 1).map((d) => d.label)).toEqual(['cima', 'baixo'])
  })
})
