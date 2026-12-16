import { describe, expect, it } from 'vitest'
import { MEETING_GRACE_MS, MeetingTracker, overlayFor, parseMeetingLine } from './meeting'

describe('parseMeetingLine', () => {
  it('lê microfone e câmera', () => {
    expect(parseMeetingLine('meeting 1 0')).toEqual({ mic: true, cam: false })
    expect(parseMeetingLine('meeting 0 1')).toEqual({ mic: false, cam: true })
    expect(parseMeetingLine('meeting 0 0')).toEqual({ mic: false, cam: false })
  })
  it('aceita espaços e CRLF nas pontas', () => {
    expect(parseMeetingLine('  meeting 1 1\r')).toEqual({ mic: true, cam: true })
  })
  it('recusa o resto (linhas da música, lixo, erro do PowerShell)', () => {
    for (const line of ['playing', 'meeting 2 0', 'meeting 1', 'meeting 1 0 1', 'meeting  1 0', 'MEETING 1 0', '']) {
      expect(parseMeetingLine(line), line).toBeNull()
    }
  })
})

describe('MeetingTracker', () => {
  it('começa fora de reunião', () => {
    expect(new MeetingTracker().state(0)).toEqual({ inMeeting: false, camera: false })
  })

  it('microfone aberto: entra na hora, de câmera desligada', () => {
    const m = new MeetingTracker()
    m.set({ mic: true, cam: false }, 1000)
    expect(m.state(1000)).toEqual({ inMeeting: true, camera: false })
  })

  it('só a câmera aberta (o Teams pode fechar o microfone no mudo) também conta', () => {
    const m = new MeetingTracker()
    m.set({ mic: false, cam: true }, 0)
    expect(m.state(0)).toEqual({ inMeeting: true, camera: true })
  })

  it('fechou tudo: continua em reunião por 5 s, depois sai', () => {
    expect(MEETING_GRACE_MS).toBe(5000)
    const m = new MeetingTracker()
    m.set({ mic: true, cam: false }, 0)
    m.set({ mic: false, cam: false }, 10_000)
    expect(m.state(10_000 + MEETING_GRACE_MS - 1).inMeeting).toBe(true)
    expect(m.state(10_000 + MEETING_GRACE_MS)).toEqual({ inMeeting: false, camera: false })
  })

  it('reabriu dentro dos 5 s: nem sai', () => {
    const m = new MeetingTracker()
    m.set({ mic: true, cam: false }, 0)
    m.set({ mic: false, cam: false }, 1000)
    m.set({ mic: true, cam: false }, 4000)
    expect(m.state(4000 + MEETING_GRACE_MS + 1).inMeeting).toBe(true)
  })

  it('a câmera desliga na hora, mesmo dentro da tolerância da reunião', () => {
    const m = new MeetingTracker()
    m.set({ mic: true, cam: true }, 0)
    expect(m.state(0).camera).toBe(true)
    m.set({ mic: true, cam: false }, 1000)
    expect(m.state(1000)).toEqual({ inMeeting: true, camera: false })
    m.set({ mic: false, cam: true }, 2000)
    m.set({ mic: false, cam: false }, 3000)
    expect(m.state(3000)).toEqual({ inMeeting: true, camera: false })
  })

  it('reset (desligou "Reagir a reuniões"): sai na hora, sem esperar', () => {
    const m = new MeetingTracker()
    m.set({ mic: true, cam: true }, 0)
    m.reset()
    expect(m.state(1)).toEqual({ inMeeting: false, camera: false })
  })
})

describe('overlayFor', () => {
  const PLAYING = { playing: true, headphones: true }
  const PAUSED_WITH_PHONES = { playing: false, headphones: true }
  const SILENT = { playing: false, headphones: false }
  const IN = { inMeeting: true, camera: false }
  const OUT = { inMeeting: false, camera: false }

  it('reunião vence a música', () => {
    expect(overlayFor(PLAYING, IN)).toBe('meeting')
    expect(overlayFor(PLAYING, { inMeeting: true, camera: true })).toBe('meeting')
    expect(overlayFor(null, IN)).toBe('meeting')
  })
  it('fora de reunião, vale a música enquanto o fone está na cabeça', () => {
    expect(overlayFor(PLAYING, OUT)).toBe('music')
    expect(overlayFor(PAUSED_WITH_PHONES, OUT)).toBe('music')
    expect(overlayFor(PLAYING, null)).toBe('music')
  })
  it('sem nenhum dos dois, nada por cima', () => {
    expect(overlayFor(SILENT, OUT)).toBe('none')
    expect(overlayFor(null, null)).toBe('none')
  })
})
