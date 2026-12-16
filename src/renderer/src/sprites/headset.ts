import type { Overlay } from '../../../shared/meeting'
import { paint } from './draw'
import { LIFT, PHONES_STEP_MS, phonesPose, type PhonesPose } from './music'

/**
 * Headset da reunião, por cima de qualquer animação, como o fone da música: posicionado pela cabeça (`Animation.head`).
 * Escuro (`g` e `k`), para não confundir com o fone azul. A primeira linha fica 1 px acima da copa, como o fone.
 */
export const HEADSET = [
  '.....gggggg.....',
  '....g......g....',
  '...g........g...',
  '...g........g...',
  '...g........g...',
  '..kg........gk..',
  '..kg........gk..',
  '..kg........gk..'
] as const

/**
 * Haste (`g`) e microfone (`k`): descem por fora da concha esquerda e viram até o lado da boca (`OO`, colunas 7–8 da
 * linha 9 do corpo). A linha 0 fica logo abaixo da concha (linha 7 do corpo).
 */
export const BOOM = ['..g....', '..g....', '...ggkk'] as const
const BOOM_ROW = 7

/** O que vai na cabeça: o fone da música ou o headset da reunião. */
export type Gear = 'phones' | 'headset'

/** O acessório de cada camada (`overlayFor`). */
export function gearFor(overlay: Overlay): Gear | null {
  if (overlay === 'meeting') return 'headset'
  if (overlay === 'music') return 'phones'
  return null
}

/** Tirar leva 2 quadros (desce um pouco, sobe e some). */
const OFF_MS = 2 * PHONES_STEP_MS

/**
 * Qual acessório aparece e em que pose, `now - changedAt` ms depois de trocar `from` por `to`. Numa troca, o que sai
 * sobe primeiro e só depois o outro desce: nunca os dois juntos. `changedAt = -Infinity` = já na pose final.
 */
export function gearPose(from: Gear | null, to: Gear | null, changedAt: number, now: number): { gear: Gear | null; pose: PhonesPose } {
  if (from === to) return { gear: to, pose: to ? 'on' : 'off' }
  if (from && now - changedAt < OFF_MS) return { gear: from, pose: phonesPose(false, changedAt, now) }
  if (!to) return { gear: null, pose: 'off' }
  return { gear: to, pose: phonesPose(true, from ? changedAt + OFF_MS : changedAt, now) }
}

/** Pixels do headset no espaço do quadro (para conferir encaixe e limites), com a parte de cada um. */
export function headsetPixels(head: { x: number; y: number }, pose: PhonesPose = 'on'): { x: number; y: number; part: 'set' | 'boom' | 'mic' }[] {
  if (pose === 'off') return []
  const lift = LIFT[pose]
  const out: { x: number; y: number; part: 'set' | 'boom' | 'mic' }[] = []
  HEADSET.forEach((row, r) => {
    for (let c = 0; c < row.length; c++) if (row[c] !== '.') out.push({ x: head.x + c, y: head.y - 1 - lift + r, part: 'set' })
  })
  BOOM.forEach((row, r) => {
    for (let c = 0; c < row.length; c++) {
      if (row[c] === '.') continue
      out.push({ x: head.x + c, y: head.y + BOOM_ROW - lift + r, part: row[c] === 'k' ? 'mic' : 'boom' })
    }
  })
  return out
}

/**
 * Desenha o headset por cima do quadro já desenhado. A haste passa por trás do que ele segura na frente do rosto
 * (`covered`): o livro, a tampa do notebook, a caixa. Assim nenhuma animação precisa de um ponto de boca próprio.
 */
export function drawHeadset(
  ctx: CanvasRenderingContext2D,
  head: { x: number; y: number },
  pose: PhonesPose,
  covered: (x: number, y: number) => boolean = () => false
): void {
  if (pose === 'off') return
  paint(ctx, { px: HEADSET, x: head.x, y: head.y - 1 - LIFT[pose] })
  for (const p of headsetPixels(head, pose)) {
    if (p.part === 'set' || covered(p.x, p.y)) continue
    paint(ctx, { px: [p.part === 'mic' ? 'k' : 'g'], x: p.x, y: p.y })
  }
}
