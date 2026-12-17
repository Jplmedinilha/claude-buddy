import { useEffect, useMemo, useState } from 'react'
import { LOCALE } from '../../shared/i18n'
import { DEFAULT_ALERT, DEFAULT_MAX_BUDDIES } from '../../shared/prefs'
import { cardFor } from '../../shared/layout'
import type { BuddyState, CrewMember, MeetingState, MusicState, UsageSnapshot, WidgetPrefs } from '../../shared/types'
import { Crew, type PlayRequest } from './components/Crew'
import { DebugPanel } from './components/DebugPanel'
import { TaskbarStrip } from './components/TaskbarStrip'
import { AlertLevel, UsageCard } from './components/UsageCard'
import { PLAY_SETUP, withDebug } from './debug'
import type { Play } from './stage'

const LOADING: UsageSnapshot = { status: 'loading', fiveHour: null, sevenDay: null, updatedAt: null }
const DEFAULT_PREFS: WidgetPrefs = {
  locked: false,
  forceMotion: false,
  hideBuddy: false,
  compact: false,
  taskbar: null,
  lang: 'pt',
  theme: 'dark',
  alertAt: DEFAULT_ALERT,
  maxBuddies: DEFAULT_MAX_BUDDIES
}
const PLAYING: MusicState = { playing: true, headphones: true }

export function App() {
  const [prefs, setPrefs] = useState(DEFAULT_PREFS)
  const [usage, setUsage] = useState(LOADING)
  /** `null` até o main mandar: quem já estava trabalhando aparece direto no lugar, sem entrar andando. */
  const [crew, setCrew] = useState<CrewMember[] | null>(null)
  const [forced, setForced] = useState<BuddyState | null>(null)
  const [size, setSize] = useState<number | null>(null)
  const [play, setPlay] = useState<PlayRequest | null>(null)
  /** `null` até o main mandar o primeiro estado (para não animar o fone ao abrir). */
  const [music, setMusic] = useState<MusicState | null>(null)
  const [forcedMusic, setForcedMusic] = useState(false)
  /** `null` até o main mandar (abriu no meio da reunião = tudo já no lugar, sem animação de entrada). */
  const [meeting, setMeeting] = useState<MeetingState | null>(null)
  const [forcedMeeting, setForcedMeeting] = useState<MeetingState | null>(null)
  /** Falta ligar a integração com o Claude Code (o main confere o settings.json das contas). */
  const [integrationMissing, setIntegrationMissing] = useState(false)
  const [debug, setDebug] = useState(false)
  const [now, setNow] = useState(Date.now)

  useEffect(() => {
    const offs = [
      window.buddy.onPrefs(setPrefs),
      window.buddy.onUsage(setUsage),
      window.buddy.onCrew(setCrew),
      window.buddy.onMusic(setMusic),
      window.buddy.onMeeting(setMeeting),
      window.buddy.onIntegration(setIntegrationMissing)
    ]
    window.buddy.ready()
    return () => offs.forEach((off) => off())
  }, [])

  // O leitor de tela e a hifenização seguem o idioma escolhido na bandeja.
  useEffect(() => {
    document.documentElement.lang = LOCALE[prefs.lang]
  }, [prefs.lang])

  // As cores do card e da pílula seguem o tema (styles.css).
  useEffect(() => {
    document.documentElement.dataset.theme = prefs.theme
  }, [prefs.theme])

  // "Reseta às…" e a marquinha de "agora" andam sozinhos.
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 30_000)
    return () => clearInterval(id)
  }, [])

  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (!e.ctrlKey || !e.shiftKey || e.code !== 'KeyD') return
      setDebug((open) => !open)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const shown = useMemo(() => (crew ? withDebug(crew, { state: forced, size }) : null), [crew, forced, size])

  const onPlay = (what: Play): void => {
    const setup = PLAY_SETUP[what]
    if (setup) setForced(setup)
    // Toda cena precisa de dois.
    if (what !== 'shuffle') setSize((n) => Math.max(n ?? crew?.length ?? 1, 2))
    setPlay({ what, n: Date.now() })
  }

  const card = cardFor(prefs.compact)
  const shownMeeting = forcedMeeting ?? meeting
  // Com os bonecos escondidos, a integração não muda nada na tela: o aviso não aparece.
  const setup = integrationMissing && !prefs.hideBuddy

  // Na faixa da barra de tarefas não cabe o painel de debug: ele só abre com o widget solto.
  if (prefs.taskbar) {
    return (
      <AlertLevel.Provider value={prefs.alertAt}>
        <TaskbarStrip
          usage={usage}
          now={now}
          crew={shown}
          height={prefs.taskbar.height}
          roof={prefs.taskbar.roof}
          locked={prefs.locked}
          hideBuddy={prefs.hideBuddy}
          forceMotion={prefs.forceMotion}
          music={forcedMusic ? PLAYING : music}
          meeting={shownMeeting}
          setup={setup}
          lang={prefs.lang}
          maxBuddies={prefs.maxBuddies}
        />
      </AlertLevel.Provider>
    )
  }

  return (
    <AlertLevel.Provider value={prefs.alertAt}>
      <UsageCard
        usage={usage}
        locked={prefs.locked}
        now={now}
        card={card}
        compact={prefs.compact}
        meeting={shownMeeting}
        forceMotion={prefs.forceMotion}
        setup={setup}
        lang={prefs.lang}
      />
      {prefs.hideBuddy || !shown ? null : (
        <Crew
          crew={shown}
          card={card}
          forceMotion={prefs.forceMotion}
          music={forcedMusic ? PLAYING : music}
          meeting={shownMeeting}
          play={play}
          maxBuddies={prefs.maxBuddies}
        />
      )}
      {debug ? (
        <DebugPanel
          forced={forced}
          onForce={setForced}
          size={size}
          onSize={setSize}
          onPlay={onPlay}
          music={forcedMusic}
          onMusic={setForcedMusic}
          meeting={forcedMeeting}
          onMeeting={setForcedMeeting}
          maxBuddies={prefs.maxBuddies}
        />
      ) : null}
    </AlertLevel.Provider>
  )
}
