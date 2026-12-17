// A busca da tela de configurações. Lógica pura: o texto da busca contra o nome e a explicação de cada item.

/** Minúsculas e sem acento: "Segurança" acha com "seguranca", "Expediente" com "EXPED". */
export const normalizeSearch = (text: string): string =>
  text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim()

/**
 * O item aparece na busca? Cada palavra da busca precisa estar em algum dos textos (nome, explicação), em qualquer ordem:
 * "notif uso" acha "Notificação" com a explicação "…o uso passa do alerta". Busca vazia: tudo aparece.
 */
export function matchesSearch(query: string, ...texts: (string | undefined)[]): boolean {
  const words = normalizeSearch(query).split(' ').filter(Boolean)
  if (words.length === 0) return true
  const haystack = normalizeSearch(texts.filter(Boolean).join(' '))
  return words.every((w) => haystack.includes(w))
}
