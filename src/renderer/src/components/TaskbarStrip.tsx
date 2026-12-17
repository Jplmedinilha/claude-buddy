import { useEffect, useRef, type CSSProperties } from 'react'
import { strings, type Lang } from '../../../shared/i18n'
import { PILL_PAD, PILL_W, stripLayout } from '../../../shared/taskbar'
import type { CrewMember, MeetingState, MusicState, UsageSnapshot } from '../../../shared/types'
import { FIVE_H, usageDetail, usageNotice, WEEK, withAccount } from '../format'
import { interactive } from '../interactive'
import { animationFor, type AnimName } from '../sprites'
import { beachChair } from '../sprites/idle'
import { GearTrack, lookAt, paintLook } from '../sprites/paint'
import { ART } from '../sprites/types'
import { StripStage } from '../strip'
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
}

/**
 * Um boneco da faixa. Onde ele está e o que faz vêm do palco a cada quadro (`stage.pose`): parado no lugar dele com a
 * animação do estado (parado = na cadeira de praia) ou passeando. A escala é inteira em pixels de tela, para a pixel art
 * ficar nítida.
 */
function StripBuddy({ stage, slot, unit, scale, forceMotion, music, meeting }: Readonly<StripBuddyProps>) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const musicRef = useRef(music)
  const meetingRef = useRef(meeting)
  const forceMotionRef = useRef(forceMotion)

  useEffect(() => {
    musicRef.current = music
    meetingRef.current = meeting
    forceMotionRef.current = forceMotion
  }, [music, meeting, forceMotion])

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
    let raf = 0

    const tick = (t: number): void => {
      raf = requestAnimationFrame(tick)
      const pose = stage.pose(slot, t)
      canvas.style.visibility = pose ? 'visible' : 'hidden'
      if (!pose) return
      if (pose.anim !== name) {
        name = pose.anim
        start = t
      }
      const anim = animationFor(name)
      const frame = Math.floor((Math.max(0, t - start) * anim.fps) / 1000) % anim.frameCount
      const next = `translate(${snap(pose.x)}px, ${snap(pose.y)}px)${pose.flip ? ' scaleX(-1)' : ''}`
      if (next !== transform) canvas.style.transform = transform = next
      const still = reduceMotion.matches && !forceMotionRef.current
      const music = musicRef.current
      const look = lookAt(name, frame, gear.pose(music, meetingRef.current, t), music, still, t)
      const key = `${look.key}:${pose.chair}`
      if (key !== drawn) {
        drawn = key
        paintLook(ctx, unit, anim, look, slot, pose.chair ? beachChair : undefined)
      }
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [stage, slot, unit, scale])

  const side = (ART * unit) / scale
  return <canvas ref={canvasRef} className="strip__buddy" style={{ width: side, height: side, visibility: 'hidden' }} aria-hidden="true" />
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
}

/**
 * Modo barra de tarefas: a pílula de uso e os bonecos dos dois lados dela, numa faixa em cima da barra de tarefas. De vez
 * em quando um passeia: anda em cima da pílula, senta na beirada dela, troca de lado (veja `strip.ts`).
 */
export function TaskbarStrip(props: Readonly<StripProps>) {
  const { usage, now, crew, height, roof, locked, hideBuddy, forceMotion, music, meeting, setup, lang, maxBuddies } = props
  const t = strings(lang)
  const layout = stripLayout(height, window.devicePixelRatio || 1, !hideBuddy, roof, maxBuddies)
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
            />
          ))
        : null}
    </>
  )
}
