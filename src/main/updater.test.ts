import { describe, expect, it, vi } from 'vitest'
import { CHECK_EVERY_MS, createUpdater, FIRST_CHECK_MS, updateMode, type Timers, type UpdaterLike } from './updater'

/** Relógio falso: os timers só disparam quando o teste avança o tempo. */
function fakeClock(): Timers & { advance(ms: number): void; pending(): number } {
  let now = 0
  let next = 1
  const timers = new Map<number, { at: number; cb: () => void }>()
  return {
    setTimeout: (cb, ms) => {
      const id = next++
      timers.set(id, { at: now + ms, cb })
      return id
    },
    clearTimeout: (id) => void timers.delete(id as number),
    advance(ms) {
      const end = now + ms
      for (;;) {
        const due = [...timers].filter(([, t]) => t.at <= end).sort((a, b) => a[1].at - b[1].at)[0]
        if (!due) break
        timers.delete(due[0])
        now = due[1].at
        due[1].cb()
      }
      now = end
    },
    pending: () => timers.size
  }
}

/** Um `autoUpdater` falso: guarda os ouvintes e responde às consultas com o que o teste mandar. */
function fakeUpdater(answer: () => Promise<{ isUpdateAvailable?: boolean; updateInfo: { version: string } } | null>) {
  const listeners = new Map<string, ((...args: unknown[]) => void)[]>()
  const u = {
    autoDownload: true,
    autoInstallOnAppQuit: false,
    logger: null as unknown,
    on: (event: string, cb: (...args: unknown[]) => void) => {
      listeners.set(event, [...(listeners.get(event) ?? []), cb])
      return u
    },
    checkForUpdates: vi.fn(answer),
    quitAndInstall: vi.fn(),
    emit: (event: string, ...args: unknown[]) => listeners.get(event)?.forEach((cb) => cb(...args))
  }
  return u satisfies UpdaterLike
}

const flush = (): Promise<void> => new Promise((r) => setTimeout(r, 0))

describe('updateMode', () => {
  const okFs = { writeFileSync: vi.fn(), unlinkSync: vi.fn() }

  it('portátil: só avisa', () => {
    expect(updateMode({ portableFile: 'C:/x/Claude-Buddy-portable.exe', appDir: 'C:/tmp', fs: okFs })).toBe('portable')
  })

  it('pasta com escrita: atualiza sozinho, e o arquivo de teste é apagado', () => {
    const fs = { writeFileSync: vi.fn(), unlinkSync: vi.fn() }
    expect(updateMode({ portableFile: undefined, appDir: 'C:/Users/x/AppData/Local/Programs/claude-buddy', fs })).toBe('auto')
    expect(fs.unlinkSync).toHaveBeenCalledWith(fs.writeFileSync.mock.calls[0][0])
  })

  it('pasta sem escrita (Program Files): só avisa', () => {
    const fs = {
      writeFileSync: () => {
        throw new Error('EPERM')
      },
      unlinkSync: vi.fn()
    }
    expect(updateMode({ portableFile: undefined, appDir: 'C:/Program Files/Claude Buddy', fs })).toBe('protected')
  })
})

describe('createUpdater', () => {
  it('auto: baixa sozinho e instala ao fechar; manual: nem um nem outro', () => {
    const a = fakeUpdater(async () => null)
    createUpdater({ updater: a, mode: 'auto', enabled: false, openExternal: vi.fn(), timers: fakeClock() })
    expect([a.autoDownload, a.autoInstallOnAppQuit]).toEqual([true, true])
    const m = fakeUpdater(async () => null)
    createUpdater({ updater: m, mode: 'portable', enabled: false, openExternal: vi.fn(), timers: fakeClock() })
    expect([m.autoDownload, m.autoInstallOnAppQuit]).toEqual([false, false])
  })

  it('procura 30 s depois de abrir e depois a cada 6 h', () => {
    const clock = fakeClock()
    const u = fakeUpdater(async () => null)
    createUpdater({ updater: u, mode: 'auto', enabled: true, openExternal: vi.fn(), timers: clock })
    clock.advance(FIRST_CHECK_MS - 1)
    expect(u.checkForUpdates).not.toHaveBeenCalled()
    clock.advance(1)
    expect(u.checkForUpdates).toHaveBeenCalledTimes(1)
    clock.advance(CHECK_EVERY_MS)
    expect(u.checkForUpdates).toHaveBeenCalledTimes(2)
  })

  it('com a preferência desligada, não consulta nada sozinho; religar consulta na hora', () => {
    const clock = fakeClock()
    const u = fakeUpdater(async () => null)
    const up = createUpdater({ updater: u, mode: 'auto', enabled: false, openExternal: vi.fn(), timers: clock })
    clock.advance(2 * CHECK_EVERY_MS)
    expect(u.checkForUpdates).not.toHaveBeenCalled()
    up.setEnabled(true)
    expect(u.checkForUpdates).toHaveBeenCalledTimes(1)
    clock.advance(CHECK_EVERY_MS)
    expect(u.checkForUpdates).toHaveBeenCalledTimes(2)
    up.setEnabled(false)
    expect(clock.pending()).toBe(0)
    clock.advance(2 * CHECK_EVERY_MS)
    expect(u.checkForUpdates).toHaveBeenCalledTimes(2)
  })

  it('falha numa consulta automática vira estado de erro, sem exceção', async () => {
    const clock = fakeClock()
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const u = fakeUpdater(async () => {
      throw new Error('sem rede')
    })
    const up = createUpdater({ updater: u, mode: 'auto', enabled: true, openExternal: vi.fn(), timers: clock })
    clock.advance(FIRST_CHECK_MS)
    await flush()
    expect(up.state()).toMatchObject({ status: 'error', error: 'sem rede' })
    expect(warn).toHaveBeenCalled()
    warn.mockRestore()
  })

  it('procurar agora funciona com a preferência desligada e diz o que achou', async () => {
    const u = fakeUpdater(async () => ({ isUpdateAvailable: true, updateInfo: { version: '0.2.0' } }))
    const up = createUpdater({ updater: u, mode: 'auto', enabled: false, openExternal: vi.fn(), timers: fakeClock() })
    expect(await up.checkNow()).toEqual({ kind: 'found', version: '0.2.0' })
    u.checkForUpdates.mockImplementation(async () => ({ isUpdateAvailable: false, updateInfo: { version: '0.1.0' } }))
    expect(await up.checkNow()).toEqual({ kind: 'latest' })
    u.checkForUpdates.mockImplementation(async () => {
      throw new Error('GitHub fora do ar')
    })
    expect(await up.checkNow()).toEqual({ kind: 'error', message: 'GitHub fora do ar' })
  })

  it('segue os eventos do updater e só instala com a versão baixada', () => {
    const u = fakeUpdater(async () => null)
    const up = createUpdater({ updater: u, mode: 'auto', enabled: false, openExternal: vi.fn(), timers: fakeClock() })
    up.install()
    expect(u.quitAndInstall).not.toHaveBeenCalled()
    u.emit('checking-for-update')
    u.emit('update-available', { version: '0.2.0' })
    expect(up.state().status).toBe('downloading')
    u.emit('update-downloaded', { version: '0.2.0' })
    up.install()
    expect(u.quitAndInstall).toHaveBeenCalledWith(true, true)
  })

  it('manual: abre a página do release da versão encontrada', () => {
    const open = vi.fn()
    const u = fakeUpdater(async () => null)
    const up = createUpdater({ updater: u, mode: 'portable', enabled: false, openExternal: open, timers: fakeClock() })
    u.emit('update-available', { version: '0.2.0' })
    up.openRelease()
    expect(open).toHaveBeenCalledWith('https://github.com/Jplmedinilha/claude-buddy/releases/tag/v0.2.0')
  })
})
