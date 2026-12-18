import { describe, expect, it } from 'vitest'
import { FESTIVE_KINDS, type FestiveKind } from '../../../shared/festive'
import { ROOF_ART } from '../../../shared/taskbar'
import { HEART } from './heart'
import { OUTFITS, outfitBody, outfitHat } from './outfits'
import { headlamp } from './tired'
import { lookAt, NO_VIBE, vibeLayers } from './paint'

const rowsOf = (kind: FestiveKind): string[] => [...OUTFITS[kind].hat, ...OUTFITS[kind].body]
/** O pixel do chapéu na linha `r` e coluna `c` do corpo. */
const hatAt = (kind: FestiveKind, r: number, c: number): string => OUTFITS[kind].hat[r + OUTFITS[kind].up]?.[c] ?? '.'

describe('peças das roupas', () => {
  it.each(FESTIVE_KINDS)('%s: 16 colunas, dentro da aba (2 a 13) e sem a cor do corpo', (kind) => {
    for (const row of rowsOf(kind)) expect(row).toMatch(/^\.\.[^oO]{12}\.\.$/)
  })
  it.each(FESTIVE_KINDS)('%s: o chapéu esconde o de palha (copa e aba)', (kind) => {
    for (let r = 0; r < 3; r++) for (let c = 5; c <= 10; c++) expect(hatAt(kind, r, c)).not.toBe('.')
    for (let c = 2; c <= 13; c++) expect(hatAt(kind, 3, c)).not.toBe('.')
  })
  it.each(FESTIVE_KINDS)('%s: não cobre os óculos nem a boca', (kind) => {
    // O chapéu para antes da linha 6 (óculos), e o corpo começa na 10, abaixo da boca.
    expect(OUTFITS[kind].hat.length - OUTFITS[kind].up).toBeLessThanOrEqual(6)
    expect(outfitBody({ x: 0, y: 0 }, kind).y).toBe(10)
  })
  it.each(FESTIVE_KINDS)('%s: cabe na janela da faixa, andando em cima da pílula', (kind) => {
    // Andando, a cabeça fica 15 pixels acima do chão, e com música o balanço (`grooveOffset`) ainda sobe 1.
    expect(15 + OUTFITS[kind].up + 1).toBeLessThanOrEqual(ROOF_ART)
  })
})

const look = (costume: FestiveKind | null): ReturnType<typeof lookAt> =>
  lookAt('walk', 0, { gear: null, pose: 'off' }, null, true, 0, { ...NO_VIBE, party: true, headlamp: true, costume })
const at = { x: 8, y: 18 }

describe('encaixe das roupas', () => {
  it('Natal na sexta: só o gorro, sem o chapéu de festa', () => {
    expect(look('christmas').extras.party).toBe(false)
    expect(look(null).extras.party).toBe(true)
  })
  it('trocar de roupa redesenha', () => {
    expect(new Set([null, ...FESTIVE_KINDS].map((k) => look(k).key)).size).toBe(FESTIVE_KINDS.length + 1)
  })
  it('a lanterna fica por cima do chapéu, e a roupa do corpo por baixo do resto do rosto', () => {
    const { top, face } = vibeLayers(at, { ...look('halloween').extras, yawn: true })
    expect(top).toEqual([outfitHat(at, 'halloween'), headlamp(at)])
    expect(face[0]).toEqual(outfitBody(at, 'halloween'))
  })
  it('o coração fica uma linha acima do chapéu', () => {
    const { above } = vibeLayers(at, { ...look('easter').extras, heart: true })
    expect(above.at(-1)!.y + HEART.length).toBe(outfitHat(at, 'easter').y - 1)
  })
})
