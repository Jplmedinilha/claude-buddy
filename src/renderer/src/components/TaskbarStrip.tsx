import { useEffect, useRef, type CSSProperties } from 'react'
import { strings, type Lang } from '../../../shared/i18n'
import { PILL_PAD, PILL_W, stripLayout } from '../../../shared/taskbar'
import { beerTime, restAnim } from '../../../shared/life'
import type { CrewMember, MeetingState, MusicState, UsageSnapshot } from '../../../shared/types'
import type { DayLabel } from '../../../shared/workday'
import { FIVE_H, usageDetail, usageNotice, WEEK, withAccount, workdayText } from '../format'
import { interactive } from '../interactive'
import { useNaps, type CelebrateRequest, type CrewVibe, type SlotRequest } from '../life'
import { animationFor, type AnimName } from '../sprites'
import { beachChair } from '../sprites/idle'
import { GearTrack, lookAt, paintLook } from '../sprites/paint'
import { ART } from '../sprites/types'
import { StripStage } from '../strip'
import { PokeTrack } from './Buddy'
import { endDrag, fractionOf, Meter, OnAir, percentOf, SetupWarning, startDrag, type WindowInfo } from './UsageCard'

/** De quanto em quanto tempo o palco da faixa olha o relógio (fim de passeio, passeio novo). */
const TICK_MS = 500

interface StripBuddyProps {
  stage: StripStage
  slot: number
  /** Pixels de tela por pixel de arte e densidade da tela: o quadro cai em pixel inteiro de tela. */
  unit: number
  scale: number
  forceMotion: boolean
  music: MusicState | null
  meeting: MeetingState | null
  vibe: CrewVibe
  asleep: boolean
  startle: number
  onWake: () => void
}

/** Onde ele dorme na faixa: na cadeira de praia. */
const NAPS_IN: readonly AnimName[] = ['idle', 'gaming']
/** A área clicável, em pixels de arte: o corpo, centrado na largura do quadro e preso embaixo. */
const POKE_W = 14
const POKE_H = 22

/**
 * Um boneco da faixa. Onde ele está e o que faz vêm do palco a cada quadro (`stage.pose`): parado no lugar dele com a
 * animação do estado (parado = na cadeira de praia) ou passeando. A escala é inteira em pixels de tela, para a pixel art
 * ficar nítida.
 */
function StripBuddy(props: Readonly<StripBuddyProps>) {
  const { stage, slot, unit, scale, forceMotion, music, meeting, vibe, asleep, startle, onWake } = props
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const pokeRef = useRef<HTMLDivElement>(null)
  const musicRef = useRef(music)
  const meetingRef = useRef(meeting)
  const forceMotionRef = useRef(forceMotion)
  const vibeRef = useRef(vibe)
  const asleepRef = useRef(asleep)
  const onWakeRef = useRef(onWake)
  const track = useRef(new PokeTrack()).current
  const nowRef = useRef<AnimName>('idle')
  const hovered = useRef(false)

  useEffect(() => {
    musicRef.current = music
    meetingRef.current = meeting
    forceMotionRef.current = forceMotion
    vibeRef.current = vibe
    asleepRef.current = asleep
    onWakeRef.current = onWake
  }, [music, meeting, forceMotion, vibe, asleep, onWake])

  const firstStartle = useRef(startle)
  useEffect(() => {
    if (startle !== firstStartle.current) track.startle(performance.now())
  }, [startle, track])

  useEffect(
    () => () => {
      if (hovered.current) window.buddy.setInteractive(false)
    },
    []
  )

  useEffect(() => {
    const canvas = canvasRef.current
    const ctx = canvas?.getContext('2d')
    if (!canvas || !ctx) return
    canvas.width = canvas.height = ART * unit
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)')
    const gear = new GearTrack()
    /** Em pixel inteiro de tela, para não borrar no meio da caminhada. */
    const snap = (v: number): number => Math.round(v * scale) / scale
    let name: AnimName | null = null
    let start = 0
    let drawn = ''
    let transform = ''
    let pokeBox = ''
    let raf = 0

    const tick = (t: number): void => {
      raf = requestAnimationFrame(tick)
      const pose = stage.pose(slot, t)
      canvas.style.visibility = pose ? 'visible' : 'hidden'
      const area = pokeRef.current
      // Passeando (ou sumido), a área clicável some: o mouse parado não pode ficar preso nela.
      const walking = !pose || stage.trip(slot) !== null
      if (area) {
        const box = walking ? 'none' : `translate(${snap(pose.x)}px, ${snap(pose.y)}px)`
        if (box !== pokeBox) {
          pokeBox = box
          area.style.display = walking ? 'none' : ''
          if (!walking) area.style.transform = box
          if (walking && hovered.current) {
            hovered.current = false
            window.buddy.setInteractive(false)
          }
        }
      }
      if (!pose) return
      const vibe = vibeRef.current
      const override = track.override(t)
      const want: AnimName = override ?? (pose.chair ? restAnim(pose.anim, vibe.minute, vibe.life) : pose.anim)
      if (want !== name) {
        name = want
        start = t
      }
      const sleeping = asleepRef.current && !override && pose.chair && NAPS_IN.includes(name)
      // O pulinho do clique é em pé, na frente da cadeira.
      const chair = pose.chair
      const anim = animationFor(name)
      const frame = sleeping ? 0 : Math.floor((Math.max(0, t - start) * anim.fps) / 1000) % anim.frameCount
      nowRef.current = name
      const next = `translate(${snap(pose.x)}px, ${snap(pose.y)}px)${pose.flip ? ' scaleX(-1)' : ''}`
      if (next !== transform) canvas.style.transform = transform = next
      const still = reduceMotion.matches && !forceMotionRef.current
      const music = musicRef.current
      const look = lookAt(name, frame, gear.pose(music, meetingRef.current, t), music, still, t, {
        party: vibe.party,
        mood: vibe.mood,
        tired: vibe.tired.has(slot),
        headlamp: vibe.headlamp && vibe.tired.has(slot),
        asleep: sleeping,
        heartUntil: track.heartUntil,
        slot
      })
      const key = `${look.key}:${chair}`
      if (key !== drawn) {
        drawn = key
        paintLook(ctx, unit, anim, look, slot, chair ? beachChair : undefined)
      }
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [stage, slot, unit, scale, track])

  const side = (ART * unit) / scale
  const art = unit / scale
  const onPoke = (): void => {
    if (!track.poke(performance.now(), nowRef.current)) return
    if (asleepRef.current) onWakeRef.current()
  }
  return (
    <>
      <canvas ref={canvasRef} className="strip__buddy" style={{ width: side, height: side, visibility: 'hidden' }} aria-hidden="true" />
      {vibe.clickable ? (
        <div
          ref={pokeRef}
          className="poke"
          style={{ display: 'none', width: side, height: side, pointerEvents: 'none' }}
        >
          {/* Só o corpo pega o clique: o resto do quadro deixa passar. */}
          <div
            style={{
              position: 'absolute',
              left: ((ART - POKE_W) / 2) * art,
              top: (ART - POKE_H) * art,
              width: POKE_W * art,
              height: POKE_H * art,
              pointerEvents: 'auto',
              cursor: 'pointer'
            }}
            onClick={onPoke}
            onPointerEnter={() => {
              hovered.current = true
              interactive.onPointerEnter()
            }}
            onPointerLeave={() => {
              hovered.current = false
              interactive.onPointerLeave()
            }}
          />
        </div>
      ) : null}
    </>
  )
}

interface RowProps {
  label: string
  info: WindowInfo
  now: number
  emptyLabel: string
  account?: string
  lang: Lang
}

/** Uma linha da pílula: "5h", a barra e a porcentagem. O resto (e a conta) fica no tooltip. */
function PillRow({ label, info, now, emptyLabel, account, lang }: Readonly<RowProps>) {
  const pct = percentOf(info.data)
  const detail = withAccount(usageDetail(info.title, info.data, now, emptyLabel, lang), account, lang)
  return (
    <div className="pill__row" title={detail}>
      <span className="pill__label">{label}</span>
      <Meter label={detail} pct={pct} fraction={fractionOf(info, now)} />
      <span className="pill__pct">{pct != null ? `${Math.round(pct)}%` : '—'}</span>
    </div>
  )
}

interface StripProps {
  usage: UsageSnapshot
  now: number
  crew: CrewMember[] | null
  /** Altura da barra de tarefas (DIP). A janela tem também o `lift` do layout, acima da barra. */
  height: number
  /** A barra está embaixo da tela: os bonecos podem subir na pílula. */
  roof: boolean
  /** A escala do monitor da faixa (pixels de tela por DIP), a mesma que o main usou para o tamanho da janela. */
  scale: number
  locked: boolean
  hideBuddy: boolean
  forceMotion: boolean
  music: MusicState | null
  meeting: MeetingState | null
  /** Falta ligar a integração com o Claude Code: um "!" na quina da pílula abre a ativação. */
  setup: boolean
  lang: Lang
  /** Lugares de cada lado da pílula. */
  maxBuddies: number
  vibe: CrewVibe
  party: CelebrateRequest | null
  napNow: SlotRequest | null
  stretchNow: SlotRequest | null
  /** A linha do expediente na base da pílula (`null` = não aparece). */
  workday: { label: DayLabel; ratio: number } | null
}

/**
 * Modo barra de tarefas: a pílula de uso e os bonecos dos dois lados dela, numa faixa em cima da barra de tarefas. De vez
 * em quando um passeia: anda em cima da pílula, senta na beirada dela, troca de lado (veja `strip.ts`).
 */
export function TaskbarStrip(props: Readonly<StripProps>) {
  const { usage, now, crew, height, roof, scale, locked, hideBuddy, forceMotion, music, meeting, setup, lang, maxBuddies } = props
  const { vibe, party, napNow, stretchNow, workday } = props
  const t = strings(lang)
  const layout = stripLayout(height, scale, !hideBuddy, roof, maxBuddies)
  const stageRef = useRef<StripStage | null>(null)
  stageRef.current ??= new StripStage()
  const stage = stageRef.current
  // No próprio render: com a escala nova, ninguém aparece no meio de um passeio calculado para a antiga.
  stage.setLayout(layout)

  useEffect(() => {
    if (crew) stage.setCrew(crew, performance.now())
  }, [stage, crew])

  useEffect(() => {
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)')
    const apply = (): void => stage.setMotion(!reduce.matches || forceMotion)
    apply()
    reduce.addEventListener('change', apply)
    return () => reduce.removeEventListener('change', apply)
  }, [stage, forceMotion])

  useEffect(() => {
    const id = setInterval(() => stage.tick(performance.now()), TICK_MS)
    return () => clearInterval(id)
  }, [stage])

  const beer = beerTime(vibe.minute, vibe.life)
  useEffect(() => {
    stage.setLife({ stretch: vibe.life.stretch, beerTime: beer })
  }, [stage, vibe.life.stretch, beer])

  useEffect(() => {
    if (party) stage.celebrate(party.level, performance.now(), party.ms)
  }, [stage, party])

  useEffect(() => {
    if (stretchNow) stage.stretchNow(stretchNow.slot, performance.now())
  }, [stage, stretchNow])

  const { asleep, startles, wake } = useNaps(crew, vibe.life.nap, napNow, party)

  const notice = usageNotice(usage, now, lang)
  const emptyLabel = usage.status === 'loading' ? t.loading : t.noData
  const { account } = usage
  const session: WindowInfo = { title: t.session, data: usage.fiveHour, durationMs: FIVE_H }
  const week: WindowInfo = { title: t.week, data: usage.sevenDay, durationMs: WEEK }
  const pillStyle: CSSProperties = { left: layout.pillX, top: layout.pillTop, width: PILL_W, height: height - 2 * PILL_PAD }

  return (
    <>
      <section
        className={locked ? 'pill' : 'pill pill--drag'}
        style={pillStyle}
        aria-label={withAccount(t.usage, account, lang)}
        onPointerDown={locked ? undefined : startDrag}
        onPointerUp={locked ? undefined : endDrag}
        onLostPointerCapture={locked ? undefined : endDrag}
        {...interactive}
      >
        {meeting?.inMeeting ? <OnAir meeting={meeting} forceMotion={forceMotion} lang={lang} /> : null}
        {setup ? <SetupWarning badge lang={lang} /> : null}
        {notice?.kind === 'replace' ? (
          <p className="pill__notice" role="status" title={withAccount(notice.text, account, lang)}>
            {notice.title}
          </p>
        ) : (
          <>
            {notice ? <span className="card__dot" role="status" aria-label={notice.text} title={notice.text} /> : null}
            <PillRow label="5h" info={session} now={now} emptyLabel={emptyLabel} account={account} lang={lang} />
            <PillRow label="7d" info={week} now={now} emptyLabel={emptyLabel} account={account} lang={lang} />
          </>
        )}
        {workday ? (
          <div
            className={workday.label.kind === 'overtime' ? 'pill__workday pill__workday--overtime' : 'pill__workday'}
            title={workdayText(workday.label, lang)}
          >
            <div style={{ width: `${(workday.label.kind === 'overtime' ? 1 : workday.ratio) * 100}%` }} />
          </div>
        ) : null}
      </section>
      {/* Depois da pílula: quem anda ou senta em cima dela fica na frente. Os bonecos não capturam o mouse. */}
      {layout.unit > 0 && crew
        ? crew.map((m) => (
            <StripBuddy
              key={m.slot}
              stage={stage}
              slot={m.slot}
              unit={layout.unit}
              scale={layout.scale}
              forceMotion={forceMotion}
              music={music}
              meeting={meeting}
              vibe={vibe}
              asleep={asleep.has(m.slot)}
              startle={startles[m.slot] ?? 0}
              onWake={() => wake(m.slot)}
            />
          ))
        : null}
    </>
  )
}
