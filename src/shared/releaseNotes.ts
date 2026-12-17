/**
 * As notas de cada versão (`release-notes/<versão>.<idioma>.md`), em markdown simples: `## título`, `- item` e
 * parágrafos, com `**negrito**` como único realce. Vira blocos que o React desenha como elementos (nunca HTML cru).
 */

export interface NoteBlock {
  kind: 'heading' | 'item' | 'text'
  text: string
}

/** Um pedaço de texto, em negrito ou não. */
export interface NoteSpan {
  text: string
  bold: boolean
}

/** Lê o markdown simples. O que não for título, item ou parágrafo (HTML, imagem, tabela) é ignorado, sem exceção. */
export function parseNotes(md: string): NoteBlock[] {
  const out: NoteBlock[] = []
  let para: string[] = []
  const flush = (): void => {
    if (para.length > 0) out.push({ kind: 'text', text: para.join(' ') })
    para = []
  }
  for (const raw of md.replace(/\r\n?/g, '\n').split('\n')) {
    const line = raw.trim()
    if (line === '') {
      flush()
      continue
    }
    const heading = /^#{1,6}(?:\s+(.*))?$/.exec(line)
    const item = /^[-*](?:\s+(.*))?$/.exec(line)
    if (heading || item) {
      flush()
      const text = ((heading ?? item)![1] ?? '').trim()
      if (text) out.push({ kind: heading ? 'heading' : 'item', text })
      continue
    }
    // Tabela, imagem, HTML, citação ou bloco de código: fora do formato, fica de fora.
    if (/^(\||!\[|<|>|```)/.test(line)) {
      flush()
      continue
    }
    para.push(line)
  }
  flush()
  return out
}

/** Divide um texto em pedaços com e sem negrito (`**assim**`). Asteriscos sem par ficam como texto. */
export function spansOf(text: string): NoteSpan[] {
  const out: NoteSpan[] = []
  const re = /\*\*(.+?)\*\*/g
  let last = 0
  for (let m = re.exec(text); m; m = re.exec(text)) {
    if (m.index > last) out.push({ text: text.slice(last, m.index), bold: false })
    out.push({ text: m[1], bold: true })
    last = m.index + m[0].length
  }
  if (last < text.length) out.push({ text: text.slice(last), bold: false })
  return out
}

/** As notas de uma versão num idioma, a partir dos arquivos embutidos (caminho → conteúdo). */
export function notesFor(files: Record<string, string>, version: string, lang: string): NoteBlock[] {
  const entry = Object.entries(files).find(([path]) => path.replace(/\\/g, '/').endsWith(`/${version}.${lang}.md`))
  return entry ? parseNotes(entry[1]) : []
}
