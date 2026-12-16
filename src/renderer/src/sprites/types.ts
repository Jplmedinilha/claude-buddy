/** Tamanho base de um frame, em pixels de arte. */
export const ART = 32

/**
 * Uma animação do bonequinho. O renderer só conhece esta interface, então dá para trocar a arte
 * em código por uma spritesheet PNG sem mexer na lógica (veja `fromMatrices` em `draw.ts`).
 */
export interface Animation {
  fps: number
  frameCount: number
  /** Coluna (em pixels de arte) do centro do personagem; fica alinhada com o ponto onde ele pisa. */
  originX: number
  /** Desenha o frame no espaço de arte ART×ART; o contexto já vem escalado e sem suavização. */
  draw(ctx: CanvasRenderingContext2D, frame: number): void
  /** Canto superior esquerdo do corpo (chapéu) no frame, para pôr o fone; `null`/ausente = sem cabeça. */
  head?(frame: number): { x: number; y: number } | null
}

/** Uma matriz ART×ART de índices da paleta (0 = transparente). */
export type Frame = number[][]
