import { ART_SIZE } from '../../../shared/layout'

/** Tamanho base de um frame, em pixels de arte. */
export const ART = ART_SIZE

/**
 * Uma animação do bonequinho. O renderer só conhece esta interface, então dá para trocar a arte
 * em código por uma spritesheet PNG sem mexer na lógica (veja `fromMatrices` em `draw.ts`).
 */
export interface Animation {
  fps: number
  frameCount: number
  /** Coluna (em pixels de arte) do centro do personagem; fica alinhada com o ponto onde ele pisa. */
  originX: number
  /**
   * Desenha o frame no espaço de arte ART×ART; o contexto já vem escalado e sem suavização.
   * `tint` é a cor do boneco (índice em `TINTS`, um por slot); ausente = a cor de sempre.
   */
  draw(ctx: CanvasRenderingContext2D, frame: number, tint?: number): void
  /** Canto superior esquerdo do corpo (chapéu) no frame, para pôr o fone; `null`/ausente = sem cabeça. */
  head?(frame: number): { x: number; y: number } | null
  /**
   * Há um objeto (livro, notebook, caixa…) neste pixel do quadro, e não o corpo nem o vazio: a haste do headset passa
   * por trás dele. Ausente = nada cobre.
   */
  covers?(frame: number, x: number, y: number): boolean
  /** Linha (em pixels de arte) que fica no chão. Ausente = a base do frame; menor = as pernas passam do chão. */
  baseY?: number
  /** Colunas ocupadas em todos os frames, relativas a `originX` (em pixels de arte): o espaço que o boneco toma. */
  bounds?: { left: number; right: number }
}

/** Uma matriz ART×ART de índices da paleta (0 = transparente). */
export type Frame = number[][]
