/**
 * Espalhe em qualquer elemento clicável. Fora deles, a janela deixa os cliques passarem
 * para o que está atrás (a área do bonequinho é transparente).
 */
export const interactive = {
  onPointerEnter: (): void => window.buddy.setInteractive(true),
  onPointerLeave: (): void => window.buddy.setInteractive(false)
}

/**
 * Como `interactive`, mas captura o clique mesmo no modo click-through. Só para o aviso da integração, que existe para
 * ser clicado. Quem usa precisa desligar ao sumir (sem o `pointerleave`, a janela ficaria segurando o mouse).
 */
export const alwaysInteractive = {
  onPointerEnter: (): void => window.buddy.setAlwaysInteractive(true),
  onPointerLeave: (): void => window.buddy.setAlwaysInteractive(false)
}
