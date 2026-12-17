import { describe, expect, it } from 'vitest'
import {
  isNewer,
  checkMessage,
  INITIAL_UPDATE,
  nextUpdate,
  releaseUrl,
  updateItems,
  type UpdateEvent,
  type UpdateMode,
  type UpdateState
} from './update'

const run = (mode: UpdateMode, ...events: UpdateEvent[]): UpdateState =>
  events.reduce((s, e) => nextUpdate(s, e, mode), INITIAL_UPDATE)

const ids = (o: Parameters<typeof updateItems>[0]): string[] => updateItems(o).map((i) => `${i.id}:${i.label}`)

describe('nextUpdate', () => {
  it('auto: procura, acha, baixa e fica pronta', () => {
    const s = run('auto', { type: 'checking' }, { type: 'available', version: '0.2.0' })
    expect(s).toEqual({ status: 'downloading', version: '0.2.0', error: null })
    expect(nextUpdate(s, { type: 'downloaded', version: '0.2.0' }, 'auto')).toEqual({ status: 'ready', version: '0.2.0', error: null })
  })

  it.each<UpdateMode>(['portable', 'protected'])('%s: só guarda a versão encontrada, sem baixar', (mode) => {
    expect(run(mode, { type: 'checking' }, { type: 'available', version: '0.2.0' })).toEqual({
      status: 'available',
      version: '0.2.0',
      error: null
    })
  })

  it('sem versão nova, volta ao começo', () => {
    expect(run('auto', { type: 'checking' }, { type: 'none' })).toEqual(INITIAL_UPDATE)
  })

  it('falha vira erro, e a próxima consulta tenta de novo', () => {
    const s = run('auto', { type: 'checking' }, { type: 'error', message: 'sem rede' })
    expect(s).toMatchObject({ status: 'error', error: 'sem rede' })
    expect(nextUpdate(s, { type: 'checking' }, 'auto').status).toBe('checking')
  })

  it('uma versão baixada não se perde numa consulta nova nem numa falha de rede', () => {
    const ready = run('auto', { type: 'available', version: '0.2.0' }, { type: 'downloaded', version: '0.2.0' })
    for (const e of [{ type: 'checking' }, { type: 'none' }, { type: 'error', message: 'x' }, { type: 'progress' }] as UpdateEvent[]) {
      expect(nextUpdate(ready, e, 'auto')).toBe(ready)
    }
    expect(nextUpdate(ready, { type: 'available', version: '0.2.0' }, 'auto')).toBe(ready)
  })

  it('no modo manual, a versão encontrada continua no menu depois de outra consulta ou de uma falha', () => {
    const found = run('portable', { type: 'available', version: '0.2.0' })
    for (const e of [{ type: 'checking' }, { type: 'none' }, { type: 'error', message: 'x' }] as UpdateEvent[]) {
      expect(nextUpdate(found, e, 'portable')).toBe(found)
    }
  })

  it('consulta nova no meio do download não apaga o download', () => {
    const s = run('auto', { type: 'available', version: '0.2.0' }, { type: 'progress' })
    expect(nextUpdate(s, { type: 'checking' }, 'auto')).toBe(s)
  })
})

describe('updateItems', () => {
  const base = { current: '0.1.0', packaged: true, mode: 'auto' as UpdateMode, enabled: true, state: INITIAL_UPDATE }

  it('em npm run dev, só a versão atual', () => {
    expect(ids({ ...base, packaged: false })).toEqual(['current:Claude Buddy 0.1.0'])
  })

  it('parado: a versão, a preferência e o procurar agora', () => {
    expect(ids(base)).toEqual(['current:Claude Buddy 0.1.0', 'enabled:Procurar novas versões', 'check:Procurar versão nova agora'])
    expect(updateItems({ ...base, enabled: false })[1]).toMatchObject({ id: 'enabled', checked: false })
  })

  it('procurando ou baixando: o item mostra o que está acontecendo, desabilitado', () => {
    expect(updateItems({ ...base, state: run('auto', { type: 'checking' }) })[2]).toEqual({
      id: 'check',
      label: 'Procurando versão nova…',
      enabled: false
    })
    expect(updateItems({ ...base, state: run('auto', { type: 'available', version: '0.2.0' }) })[2]).toEqual({
      id: 'check',
      label: 'Baixando a versão 0.2.0…',
      enabled: false
    })
  })

  it('auto, versão baixada: reiniciar e instalar', () => {
    const state = run('auto', { type: 'downloaded', version: '0.2.0' })
    expect(ids({ ...base, state })).toContain('install:Reiniciar e instalar a versão 0.2.0')
  })

  it.each<UpdateMode>(['portable', 'protected'])('%s, versão encontrada: baixar (nunca instalar)', (mode) => {
    const state = run(mode, { type: 'available', version: '0.2.0' })
    const list = ids({ ...base, mode, state })
    expect(list).toContain('download:Baixar a versão 0.2.0')
    expect(list.some((i) => i.startsWith('install'))).toBe(false)
  })

  it('erro: volta a oferecer o procurar agora', () => {
    const state = run('auto', { type: 'error', message: 'x' })
    expect(updateItems({ ...base, state })[2]).toMatchObject({ id: 'check', enabled: true })
  })
})

describe('checkMessage', () => {
  it('já na mais nova', () => {
    expect(checkMessage({ kind: 'latest' }, '0.1.0', 'auto', INITIAL_UPDATE).message).toBe('Você já está na versão mais nova (0.1.0).')
  })

  it('auto: baixando; ou já baixada', () => {
    expect(checkMessage({ kind: 'found', version: '0.2.0' }, '0.1.0', 'auto', INITIAL_UPDATE).message).toBe('Baixando a versão 0.2.0…')
    const ready = run('auto', { type: 'downloaded', version: '0.2.0' })
    expect(checkMessage({ kind: 'found', version: '0.2.0' }, '0.1.0', 'auto', ready).message).toBe('A versão 0.2.0 já foi baixada.')
  })

  it('manual: manda usar o item de baixar', () => {
    expect(checkMessage({ kind: 'found', version: '0.2.0' }, '0.1.0', 'portable', INITIAL_UPDATE)).toEqual({
      message: 'A versão 0.2.0 está disponível.',
      detail: 'Use "Baixar a versão 0.2.0" no menu da bandeja.'
    })
  })

  it('erro: mostra o motivo', () => {
    expect(checkMessage({ kind: 'error', message: 'sem rede' }, '0.1.0', 'auto', INITIAL_UPDATE)).toEqual({
      message: 'Não deu para procurar versão nova.',
      detail: 'sem rede'
    })
  })
})

it('releaseUrl aponta para a tag do release no GitHub', () => {
  expect(releaseUrl('0.2.0')).toBe('https://github.com/Jplmedinilha/claude-buddy/releases/tag/v0.2.0')
})

describe('em inglês', () => {
  const base = { current: '0.1.0', packaged: true, mode: 'auto' as UpdateMode, enabled: true, state: INITIAL_UPDATE, lang: 'en' as const }

  it('os itens da bandeja', () => {
    expect(ids(base)).toEqual(['current:Claude Buddy 0.1.0', 'enabled:Check for new versions', 'check:Check for a new version now'])
    const state = run('auto', { type: 'downloaded', version: '0.2.0' })
    expect(ids({ ...base, state })).toContain('install:Restart and install version 0.2.0')
  })

  it('a resposta do procurar agora', () => {
    expect(checkMessage({ kind: 'latest' }, '0.1.0', 'auto', INITIAL_UPDATE, 'en').message).toBe("You're on the latest version (0.1.0).")
    expect(checkMessage({ kind: 'found', version: '0.2.0' }, '0.1.0', 'portable', INITIAL_UPDATE, 'en')).toEqual({
      message: 'Version 0.2.0 is available.',
      detail: 'Use "Download version 0.2.0" in the tray menu.'
    })
  })
})

describe('isNewer', () => {
  it('compara número a número (0.10.0 é mais nova que 0.5.0)', () => {
    expect(isNewer('0.5.0', '0.4.0')).toBe(true)
    expect(isNewer('0.10.0', '0.5.0')).toBe(true)
    expect(isNewer('0.4.0', '0.5.0')).toBe(false)
    expect(isNewer('1.0.0', '0.99.99')).toBe(true)
    expect(isNewer('v0.5.1', '0.5.0')).toBe(true)
  })
  it('versão igual ou texto inválido = não', () => {
    expect(isNewer('0.5.0', '0.5.0')).toBe(false)
    expect(isNewer('abc', '0.5.0')).toBe(false)
    expect(isNewer('0.5.0', '')).toBe(false)
  })
})
