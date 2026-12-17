import type { Layer } from './draw'

/**
 * Chapéu de festa da sexta-feira: um cone listrado (rosa e azul) com um pompom dourado, em cima da copa do chapéu de
 * palha. Posicionado pela cabeça (\`Animation.head\`), como o fone. As mesmas cores vão nos fogos do \`finale\` de sexta.
 */
export const PARTY_HAT = ['..s...', '..p...', '..up..', '.ppuu.', '.uupp.', 'ppuupp'] as const
/** Cores do chapéu (para os fogos de sexta). */
export const PARTY_COLORS = ['p', 'u', 's'] as const

/** O chapéu sobre a cabeça em \`head\` (canto do corpo): a última linha fica logo acima da copa. */
export const partyHat = (head: { x: number; y: number }): Layer => ({ px: PARTY_HAT, x: head.x + 5, y: head.y - PARTY_HAT.length })
