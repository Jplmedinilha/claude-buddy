import { describe, expect, it } from 'vitest'
import { notesFor, parseNotes, spansOf } from './releaseNotes'

describe('parseNotes', () => {
  it('lê títulos, itens e parágrafos', () => {
    const md = '## Novidades\n- **Expediente:** uma barra.\n- Outra coisa\n\nUm parágrafo\nque continua.\r\n\n## Correções\n* conserto'
    expect(parseNotes(md)).toEqual([
      { kind: 'heading', text: 'Novidades' },
      { kind: 'item', text: '**Expediente:** uma barra.' },
      { kind: 'item', text: 'Outra coisa' },
      { kind: 'text', text: 'Um parágrafo que continua.' },
      { kind: 'heading', text: 'Correções' },
      { kind: 'item', text: 'conserto' }
    ])
  })
  it('ignora HTML, imagem e tabela sem lançar exceção', () => {
    expect(parseNotes('<b>oi</b>\n![x](y.png)\n| a | b |\n```\ncódigo')).toEqual([{ kind: 'text', text: 'código' }])
    expect(parseNotes('')).toEqual([])
    // Título ou item sem texto não vira bloco vazio.
    expect(parseNotes('## \n- ')).toEqual([])
  })
})

describe('spansOf', () => {
  it('negrito é o único realce', () => {
    expect(spansOf('**Expediente:** uma barra')).toEqual([
      { text: 'Expediente:', bold: true },
      { text: ' uma barra', bold: false }
    ])
  })
  it('asterisco sem par fica como texto', () => {
    expect(spansOf('a ** b')).toEqual([{ text: 'a ** b', bold: false }])
  })
})

describe('notesFor', () => {
  it('acha o arquivo da versão e do idioma', () => {
    const files = { '../../release-notes/0.5.0.pt.md': '## Oi', '../../release-notes/0.5.0.en.md': '## Hi' }
    expect(notesFor(files, '0.5.0', 'en')).toEqual([{ kind: 'heading', text: 'Hi' }])
    expect(notesFor(files, '0.6.0', 'en')).toEqual([])
  })
})
