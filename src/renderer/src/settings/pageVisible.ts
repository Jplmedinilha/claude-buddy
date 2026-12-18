import { createContext } from 'react'

/**
 * A página aberta é visível. O provador lê isto para parar de animar enquanto está escondido: as páginas continuam
 * montadas (o que foi digitado e o resultado do "Procurar agora" ficam), só com `hidden`. Fica à parte do
 * `SettingsApp` para o provador não importar a tela que o importa.
 */
export const PageVisible = createContext(true)
