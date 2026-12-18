import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { clockTime, realDelay, type ClockOptions } from '../../shared/clock'
import { DEFAULT_FESTIVE, festiveOn } from '../../shared/festive'
import { LOCALE } from '../../shared/i18n'
import { DEFAULT_ALERT, DEFAULT_MAX_BUDDIES } from '../../shared/prefs'
import { cardFor, winFor } from '../../shared/layout'
import { DEFAULT_LIFE, headlampHour, partyDay } from '../../shared/life'
import { ResetWatch, usageMood, type Mood } from '../../shared/mood'
import type { BuddyState, CrewMember, MeetingState, MusicState, UsageSnapshot, WidgetPrefs } from '../../shared/types'
import {
  ACTIVE_MS,
  beats,
  dayLabel,
  dayProgress,
  DEFAULT_WORKDAY,
  inOvertimeWindow,
  minuteOf,
  nextMilestone,
  showAt,
  SHOW_MS,
  trackOvertime,
  type ShowLevel
} from '../../shared/workday'
import { Crew, type PlayRequest } from './components/Crew'
import { DebugPanel, type LifeDebug } from './components/DebugPanel'
import { Fireworks } from './components/Fireworks'
import { TaskbarStrip } from './components/TaskbarStrip'
import { AlertLevel, UsageCard } from './components/UsageCard'
import { WorkdayBar } from './components/WorkdayBar'
import { PLAY_SETUP, withDebug } from './debug'
import type { ShowSpec } from './fireworks'
import { useAway } from './grab'
import type { CelebrateRequest, CrewVibe, SlotRequest } from './life'
import type { Play } from './stage'

const LOADING: UsageSnapshot = { status: 'loading', fiveHour: null, sevenDay: null, updatedAt: null }
const DEFAULT_PREFS: WidgetPrefs = {
  locked: false,
  clickThrough: true,
  workday: DEFAULT_WORKDAY,
  life: DEFAULT_LIFE,
  festive: DEFAULT_FESTIVE,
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
/** O relógio da tela: "Reseta às…", a marquinha de "agora" e tudo do expediente. No mock, corre mais (1 h por minuto). */
const CLOCK_MS = 30_000
const MOCK_CLOCK_MS = 2_000

/** De onde veio o show: o marco e o "Ver o show" seguem as preferências; o debug, não. */
type ShowSource = 'milestone' | 'preview' | 'debug'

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
  /** Debug: deslocamento do horário, dia da semana e humor forçados. */
  const [lifeDebug, setLifeDebug] = useState<LifeDebug>({ offsetMs: 0, weekday: null, mood: null, costume: null })
  /** Os fogos no ar (`n` troca o componente a cada show). */
  const [show, setShow] = useState<(ShowSpec & { n: number }) | null>(null)
  const [party, setParty] = useState<CelebrateRequest | null>(null)
  const away = useAway()
  const [napNow, setNapNow] = useState<SlotRequest | null>(null)
  const [stretchNow, setStretchNow] = useState<SlotRequest | null>(null)
  /** Hora extra: desde quando (no relógio do expediente), zerada à meia-noite. */
  const [overtimeSince, setOvertimeSince] = useState<number | null>(null)
  /** Quando cada slot teve evento pela última vez (mudou de estado ou está trabalhando). */
  const lastEvent = useRef(new Map<number, number>())
  const lastMood = useRef<Mood>('calm')
  const resetWatch = useRef(new ResetWatch())
  const [reduceMotion, setReduceMotion] = useState(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches)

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

  // "Reseta às…", a marquinha de "agora" e o expediente andam sozinhos.
  const fast = prefs.clock
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), fast ? MOCK_CLOCK_MS : CLOCK_MS)
    return () => clearInterval(id)
  }, [fast])

  useEffect(() => {
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)')
    const apply = (): void => setReduceMotion(reduce.matches)
    reduce.addEventListener('change', apply)
    return () => reduce.removeEventListener('change', apply)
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

  // Atividade por slot: um evento muda o estado; trabalhando, ele continua ativo.
  useEffect(() => {
    if (!shown) return
    const t = Date.now()
    const seen = lastEvent.current
    const prev = new Map(seen)
    for (const { slot, state } of shown) if (state !== 'idle' || !prev.has(slot)) seen.set(slot, t)
    for (const slot of [...seen.keys()]) if (!shown.some((m) => m.slot === slot)) seen.delete(slot)
  }, [shown])

  const { workday, life } = prefs
  const clock: ClockOptions = useMemo(
    () => ({ fast, offsetMs: lifeDebug.offsetMs, weekday: lifeDebug.weekday }),
    [fast, lifeDebug.offsetMs, lifeDebug.weekday]
  )
  const date = new Date(clockTime(now, clock))
  const minute = minuteOf(date)
  const progress = dayProgress(date, workday)
  const tired = new Set<number>()
  for (const { slot, state } of shown ?? []) {
    if (state !== 'idle' || now - (lastEvent.current.get(slot) ?? -Infinity) < ACTIVE_MS) tired.add(slot)
  }
  const active = tired.size > 0
  const overtimeWindow = inOvertimeWindow(progress.phase, workday)

  useEffect(() => {
    setOvertimeSince((prev) => trackOvertime(prev, date, overtimeWindow, active))
    // `date` muda a cada render; o que importa é o relógio de 30 s e a atividade.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [now, clock, overtimeWindow, active])

  const label = dayLabel(date, workday, overtimeSince, active)
  const overtime = label?.kind === 'overtime'

  // Humor do uso: o último vale enquanto não chega dado novo.
  const mood = useMemo(() => {
    const next = usageMood(usage, prefs.alertAt, lastMood.current)
    lastMood.current = next
    return next
  }, [usage, prefs.alertAt])

  const shownMeeting = forcedMeeting ?? meeting
  const motion = !reduceMotion || prefs.forceMotion
  const inMeeting = !!shownMeeting?.inMeeting

  /** Um show: fogos (fora da faixa) e comemoração, cada um com a preferência dele. Menor que o atual é ignorado. */
  const startShow = useCallback(
    (level: ShowLevel, source: ShowSource, ms = SHOW_MS[level]): void => {
      if (source !== 'debug' && (!motion || inMeeting)) return
      const fireworks = source === 'debug' || workday.fireworks
      const celebrate = source === 'debug' || workday.celebrate
      const n = Date.now()
      if (fireworks && !prefs.taskbar) {
        const friday = new Date(clockTime(n, clock)).getDay() === 5
        setShow((cur) => (beats(level, cur?.level ?? null) ? { level, ms, friday, n } : cur))
      }
      if (celebrate) setParty({ level, ms, n })
    },
    [motion, inMeeting, workday.fireworks, workday.celebrate, prefs.taskbar, clock]
  )
  const startRef = useRef(startShow)
  startRef.current = startShow

  /** O mesmo marco não dispara duas vezes quando o timer é rearmado dentro da janela de 90 s. */
  const lastFired = useRef(0)
  // Marcos do expediente: um setTimeout exato para o próximo; a janela de 90 s de `showAt` decide se ainda vale.
  const [armed, setArmed] = useState(0)
  useEffect(() => {
    if (!workday.enabled || (!workday.fireworks && !workday.celebrate)) return
    const at = (): Date => new Date(clockTime(Date.now(), clock))
    const due = showAt(at(), workday)
    if (due && due.startsAt !== lastFired.current) {
      lastFired.current = due.startsAt
      startRef.current(due.level, 'milestone', due.ms)
    }
    const next = nextMilestone(at(), workday)
    if (!next) return
    const id = setTimeout(() => setArmed((a) => a + 1), realDelay(next.at, Date.now(), clock) + 50)
    return () => clearTimeout(id)
  }, [workday, clock, armed])

  // Rearmado ao voltar a ficar visível (o PC acordou, a janela reapareceu).
  useEffect(() => {
    const onVisible = (): void => {
      if (document.visibilityState === 'visible') setArmed((a) => a + 1)
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => document.removeEventListener('visibilitychange', onVisible)
  }, [])

  // "Ver o show" na tela de configurações.
  useEffect(() => window.buddy.onShow((level) => startRef.current(level, 'preview')), [])

  // A sessão de 5 h resetou: os bonecos comemoram (sem fogos).
  useEffect(() => {
    if (!resetWatch.current.next(usage) || !life.resetParty || !motion || inMeeting) return
    setParty({ level: 'medium', ms: SHOW_MS.medium, n: Date.now() })
    // Só o snapshot novo dispara.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [usage])

  const onPlay = (what: Play): void => {
    const setup = PLAY_SETUP[what]
    if (setup) setForced(setup)
    // Toda cena precisa de dois.
    if (what !== 'shuffle') setSize((n) => Math.max(n ?? crew?.length ?? 1, 2))
    setPlay({ what, n: Date.now() })
  }

  const firstSlot = shown?.[0]?.slot ?? 0
  const vibe: CrewVibe = {
    minute,
    life,
    party: partyDay(date.getDay(), life),
    costume: lifeDebug.costume ?? festiveOn(date, prefs.festive),
    mood: lifeDebug.mood ?? (life.sweat ? mood : 'calm'),
    tired: overtime ? tired : new Set(),
    headlamp: overtime && headlampHour(minute),
    clickable: life.poke && !prefs.clickThrough
  }
  // `vibe` muda a cada render; os bonecos leem por ref, então um objeto estável evita re-render à toa.
  const vibeKey = JSON.stringify({ ...vibe, tired: [...vibe.tired] })
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const stableVibe = useMemo(() => vibe, [vibeKey])

  const card = cardFor(prefs.compact, label !== null)
  // Com os bonecos escondidos, a integração não muda nada na tela: o aviso não aparece.
  const setup = integrationMissing && !prefs.hideBuddy
  const lifeProps = { vibe: stableVibe, party, napNow, stretchNow, away }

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
          scale={prefs.taskbar.scale}
          locked={prefs.locked}
          hideBuddy={prefs.hideBuddy}
          forceMotion={prefs.forceMotion}
          music={forcedMusic ? PLAYING : music}
          meeting={shownMeeting}
          setup={setup}
          lang={prefs.lang}
          maxBuddies={prefs.maxBuddies}
          workday={label ? { label, ratio: progress.ratio } : null}
          {...lifeProps}
        />
      </AlertLevel.Provider>
    )
  }

  const win = winFor(prefs.maxBuddies)
  return (
    <AlertLevel.Provider value={prefs.alertAt}>
      <UsageCard
        workday={
          label ? (
            <WorkdayBar label={label} ratio={progress.ratio} workday={workday} compact={prefs.compact} lang={prefs.lang} />
          ) : null
        }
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
          {...lifeProps}
        />
      )}
      {show ? (
        <Fireworks
          key={show.n}
          show={show}
          card={card}
          width={win.w}
          height={win.h}
          onDone={() => setShow((cur) => (cur?.n === show.n ? null : cur))}
        />
      ) : null}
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
          life={lifeDebug}
          onLife={setLifeDebug}
          onShow={(level) => startShow(level, 'debug')}
          onReset={() => setParty({ level: 'medium', ms: SHOW_MS.medium, n: Date.now() })}
          onNap={() => setNapNow({ slot: firstSlot, n: Date.now() })}
          onStretch={() => setStretchNow({ slot: firstSlot, n: Date.now() })}
        />
      ) : null}
    </AlertLevel.Provider>
  )
}
