import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { parseNotes } from '../shared/releaseNotes'

const root = join(__dirname, '..', '..')
const version: string = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).version

describe('notas da versão', () => {
  it.each(['en', 'pt'])('a versão do package.json tem as notas em %s, com conteúdo', (lang) => {
    const file = join(root, 'release-notes', `${version}.${lang}.md`)
    expect(existsSync(file), file).toBe(true)
    const blocks = parseNotes(readFileSync(file, 'utf8'))
    expect(blocks.some((b) => b.kind === 'item' || b.kind === 'text')).toBe(true)
  })
})
