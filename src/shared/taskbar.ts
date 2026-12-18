/**
 * Modo barra de tarefas: a janela vira uma faixa em cima da barra de tarefas, com a pílula de uso no meio e lugar para os
 * bonecos dos dois lados dela. Com a barra embaixo, a faixa sobe um pouco acima da barra (`lift`), para os bonecos
 * andarem em cima da pílula. Aqui ficam só as contas (posição, escala, larguras), sem Electron.
 */
import { ART_SIZE, type Rect } from './layout'
import { DEFAULT_MAX_BUDDIES } from './prefs'

/** Altura da barra de tarefas do Windows 11 (DIP). Vale quando ela não reserva espaço: oculta automaticamente ou na vertical. */
export const DEFAULT_TASKBAR_H = 48
/**
 * Palpite da largura da área de notificação com o relógio (DIP), para quando o Windows não diz onde está o ícone do app
 * na bandeja. Sem posição salva, a faixa fica colada à esquerda da área de notificação: entre os ícones dos apps e a
 * bandeja costuma sobrar espaço. Daí o usuário arrasta.
 */
export const TRAY_GUESS = 360
/** Espaço entre a faixa e a área de notificação, na posição inicial (DIP). */
export const TRAY_GAP = 8
/** Largura da pílula de uso (DIP). */
export const PILL_W = 112
/** Espaço entre a pílula e as bordas de cima e de baixo da barra de tarefas (DIP). */
export const PILL_PAD = 4
/** Espaço entre o boneco mais perto e a pílula (DIP). */
export const STRIP_GAP = 6
/** Pixels de tela livres em cima e embaixo dos bonecos. */
const PAD_PX = 2
/**
 * Quanto do boneco (em pixels de arte) passa da linha onde ele pisa, andando em cima da pílula: o corpo de 14, o fone e
 * uma folga para o pulo. Os chapéus das festas sobem até 7 acima da cabeça (15 acima do chão) e o balanço da música
 * ainda sobe 1, por isso 23. O resto do quadro de 32 é transparente e pode ficar fora da janela.
 */
export const ROOF_ART = 23

/**
 * A área da barra de tarefas (DIP). `reserved` = achada pelo espaço que ela reserva; senão, suposta na borda de baixo.
 * `top` = a barra está em cima da tela (Windows 10): não há espaço acima dela para a faixa subir.
 */
export interface TaskbarRect extends Rect {
  reserved: boolean
  top: boolean
}

/**
 * A barra de tarefas é a faixa da tela fora da área de trabalho. Embaixo ou em cima, ocupando a largura toda. Oculta
 * automaticamente ou na vertical, não sobra faixa horizontal: aí a borda de baixo, na altura padrão.
 */
export function findTaskbar(bounds: Rect, work: Rect): TaskbarRect {
  const fullWidth = work.x === bounds.x && work.w === bounds.w
  const below = bounds.y + bounds.h - (work.y + work.h)
  const above = work.y - bounds.y
  if (fullWidth && below > 0) return { x: bounds.x, y: work.y + work.h, w: bounds.w, h: below, reserved: true, top: false }
  if (fullWidth && above > 0) return { x: bounds.x, y: bounds.y, w: bounds.w, h: above, reserved: true, top: true }
  const h = Math.min(DEFAULT_TASKBAR_H, bounds.h)
  return { x: bounds.x, y: bounds.y + bounds.h - h, w: bounds.w, h, reserved: false, top: false }
}

/**
 * Medidas da faixa. Posições em DIP a partir do canto da janela, mas os bonecos caem em pixel inteiro de tela, para a
 * pixel art ficar nítida.
 */
export interface StripLayout {
  /** Largura da janela (DIP). */
  width: number
  /** Altura da barra de tarefas (DIP). A janela tem `lift + height`. */
  height: number
  /** Quanto a janela sobe acima da barra de tarefas, para os bonecos andarem em cima da pílula (DIP). 0 = não sobem. */
  lift: number
  /** Densidade da tela (pixels de tela por DIP). */
  scale: number
  /** Pixels de tela por pixel de arte. 0 = não cabe boneco: só a pílula. */
  unit: number
  /** Lado do quadro de um boneco (DIP). */
  slot: number
  /** Topo dos quadros dos bonecos no chão (DIP). */
  slotTop: number
  /** Onde começa a pílula (DIP). */
  pillX: number
  /** Topo da pílula (DIP): a linha onde os bonecos pisam lá em cima. */
  pillTop: number
  /** Lugares de cada lado da pílula: o máximo de bonecos, para todos caberem do mesmo lado. */
  perSide: number
}

/**
 * A maior escala inteira em que o boneco (32 pixels de arte) cabe na altura da barra, com 2 pixels de folga em cima e
 * embaixo: 1 em 100% e 125%, 2 de 150% a 200%. Há `perSide` lugares de cada lado da pílula, o máximo de bonecos (a
 * janela não muda de largura quando alguém chega, sai ou troca de lado); o que sobra é transparente e deixa o clique
 * passar. `roof` = há espaço acima da barra (ela está embaixo).
 */
export function stripLayout(height: number, scale: number, buddies: boolean, roof = true, perSide = DEFAULT_MAX_BUDDIES): StripLayout {
  const heightPx = Math.round(height * scale)
  const unit = buddies ? Math.max(0, Math.floor((heightPx - 2 * PAD_PX) / ART_SIZE)) : 0
  const slotPx = ART_SIZE * unit
  const sidePx = unit > 0 ? perSide * slotPx + Math.round(STRIP_GAP * scale) : 0
  const lift = unit > 0 && roof ? Math.max(0, Math.ceil((ROOF_ART * unit) / scale - PILL_PAD)) : 0
  const pillX = sidePx / scale
  const pillEndPx = Math.round((pillX + PILL_W) * scale)
  return {
    width: Math.ceil((pillEndPx + sidePx) / scale),
    height,
    lift,
    scale,
    unit,
    slot: slotPx / scale,
    slotTop: lift + (heightPx - PAD_PX - slotPx) / scale,
    pillX,
    pillTop: lift + PILL_PAD,
    perSide
  }
}

/** Borda direita da pílula, a partir da esquerda da janela (DIP). É ela que fica salva e parada no lugar. */
export const pillRight = (layout: StripLayout): number => layout.pillX + PILL_W

/**
 * Onde fica o quadro do boneco `i` (0 = o mais perto da pílula), em DIP a partir da esquerda da janela: à esquerda da
 * pílula ou, com `right`, à direita dela.
 */
export function slotX(layout: StripLayout, i: number, right = false): number {
  const slotPx = ART_SIZE * layout.unit
  const gapPx = Math.round(STRIP_GAP * layout.scale)
  if (right) return (Math.round(pillRight(layout) * layout.scale) + gapPx + i * slotPx) / layout.scale
  return (Math.round(layout.pillX * layout.scale) - gapPx - (i + 1) * slotPx) / layout.scale
}

/**
 * Onde começa a área de notificação (DIP, na tela): o ícone do app na bandeja, ou a setinha dos ícones escondidos, que é
 * onde o Windows 11 põe um ícone novo. Ícone fora da barra (outro monitor, sem bandeja): `undefined`.
 */
export function trayEdge(taskbar: TaskbarRect, icon: Rect | null): number | undefined {
  if (!icon || icon.w <= 0) return undefined
  const inside = icon.x >= taskbar.x && icon.x < taskbar.x + taskbar.w && icon.y >= taskbar.y && icon.y < taskbar.y + taskbar.h
  return inside ? icon.x : undefined
}

/** O que `stripBounds` precisa da faixa: a largura, a borda direita da pílula e quanto sobe acima da barra (DIP). */
export type StripSize = Pick<StripLayout, 'width' | 'lift'> & { pillRight: number }

export const stripSize = (layout: StripLayout): StripSize => ({ width: layout.width, lift: layout.lift, pillRight: pillRight(layout) })

/**
 * A janela da faixa: em cima da barra, na altura dela mais o `lift`. A posição salva é a da borda direita da pílula
 * (`savedRight`, DIP a partir da ponta esquerda da barra): a pílula fica parada quando os bonecos aparecem ou somem. Sem
 * posição salva, a janela inteira fica colada à esquerda da área de notificação (`tray`, ou o palpite). Nunca sai da
 * barra, nem se a tela encolheu depois de salvar.
 */
export function stripBounds(taskbar: TaskbarRect, size: StripSize, savedRight?: number, tray?: number): Rect {
  const { width, lift, pillRight: pill } = size
  const max = Math.max(0, taskbar.w - width)
  const edge = tray === undefined ? taskbar.w - TRAY_GUESS : tray - taskbar.x
  const left = savedRight === undefined ? edge - TRAY_GAP - width : savedRight - pill
  const offset = Math.min(max, Math.max(0, left))
  return { x: taskbar.x + Math.round(offset), y: taskbar.y - lift, w: width, h: taskbar.h + lift }
}

/** Arrastando: a faixa segue o cursor só na horizontal, presa à barra. Devolve a posição e a borda da pílula a salvar. */
export function dragStrip(taskbar: TaskbarRect, size: StripSize, x: number): { bounds: Rect; right: number } {
  const bounds = stripBounds(taskbar, size, x - taskbar.x + size.pillRight)
  return { bounds, right: bounds.x - taskbar.x + size.pillRight }
}

/** Um monitor como o Electron descreve: `bounds` em DIP e a escala, para mostrar a resolução de verdade. */
export interface ScreenDisplay {
  id: number
  label: string
  bounds: Rect
  scaleFactor: number
}

/** Um monitor na lista da tela de configurações. `n` conta da esquerda para a direita, como os monitores estão na mesa. */
export interface DisplayChoice {
  id: number
  n: number
  /** O nome do monitor que o Windows dá ("DELL P2419H"); pode vir vazio. */
  label: string
  /** Resolução em pixels de tela (não em DIP): é a que o usuário reconhece. */
  width: number
  height: number
  primary: boolean
}

/**
 * O monitor da faixa: o escolhido, se ainda está ligado; senão o principal. O escolhido que foi desconectado continua
 * salvo e volta a valer quando ele voltar (como a conta salva que sumiu).
 */
export function chooseDisplay<T extends { id: number }>(displays: readonly T[], saved: number | undefined, primary: T): T {
  return (saved === undefined ? undefined : displays.find((d) => d.id === saved)) ?? primary
}

/** A lista de monitores para escolher, da esquerda para a direita (empate: o de cima primeiro). */
export function displayChoices(displays: readonly ScreenDisplay[], primaryId: number): DisplayChoice[] {
  return [...displays]
    .sort((a, b) => a.bounds.x - b.bounds.x || a.bounds.y - b.bounds.y)
    .map((d, i) => ({
      id: d.id,
      n: i + 1,
      label: d.label.trim(),
      width: Math.round(d.bounds.w * d.scaleFactor),
      height: Math.round(d.bounds.h * d.scaleFactor),
      primary: d.id === primaryId
    }))
}

/** Linha do PowerShell: `fullscreen 1` = um app em tela cheia (a barra de tarefas sumiu). */
export function parseFullscreenLine(line: string): boolean | null {
  const m = /^fullscreen ([01])$/.exec(line.trim())
  return m ? m[1] === '1' : null
}
