/**
 * Espalhe em qualquer elemento clicável. Fora deles, a janela deixa os cliques passarem
 * para o que está atrás (a área do bonequinho é transparente).
 */
export const interactive = {
  onPointerEnter: (): void => window.buddy.setInteractive(true),
  onPointerLeave: (): void => window.buddy.setInteractive(false)
}
