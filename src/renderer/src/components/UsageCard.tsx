import type { CSSProperties, PointerEvent } from 'react'
import type { Rect } from '../../../shared/layout'
import type { MeetingState, UsageSnapshot, UsageWindow } from '../../../shared/types'
import {
  elapsedFraction,
  FIVE_H,
  isHigh,
  meetingLabel,
  resetLabel,
  sessionNowLabel,
  usageDetail,
  usageNotice,
  WEEK,
  weekNowLabel
} from '../format'
import { interactive } from '../interactive'

/** Legenda de "agora" embaixo da marquinha, sem vazar pelas pontas da barra. */
function nowStyle(fraction: number): CSSProperties {
  if (fraction < 0.25) return { left: 0 }
  if (fraction > 0.75) return { right: 0 }
  return { left: `${fraction * 100}%`, transform: 'translateX(-50%)' }
}

interface WindowInfo {
  title: string
  data: UsageWindow | null
  durationMs: number
}

const percentOf = (data: UsageWindow | null): number | null => data?.utilization ?? null
const fractionOf = (w: WindowInfo, now: number): number | null =>
  w.data?.resetsAt ? elapsedFraction(w.data.resetsAt, w.durationMs, now) : null

/** A barra: preenchimento (vermelho acima de 80%) e a marquinha de "agora". */
function Meter({
  label,
  pct,
  fraction,
  tooltip
}: Readonly<{ label: string; pct: number | null; fraction: number | null; tooltip?: string }>) {
  return (
    <div
      className="bar"
      role="meter"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={pct ?? undefined}
      title={tooltip}
    >
      <div
        className={pct != null && isHigh(pct) ? 'bar__fill bar__fill--high' : 'bar__fill'}
        style={{ width: `${Math.min(100, Math.max(0, pct ?? 0))}%` }}
      />
      {fraction != null ? <div className="bar__now" style={{ left: `${fraction * 100}%` }} /> : null}
    </div>
  )
}

interface RowProps {
  info: WindowInfo
  nowLabel: (fraction: number) => string
  emptyLabel: string
  now: number
}

function UsageRow({ info, nowLabel, emptyLabel, now }: Readonly<RowProps>) {
  const pct = percentOf(info.data)
  const fraction = fractionOf(info, now)

  return (
    <div className="row">
      <div className="row__label">
        <span className="row__title">{info.title}</span>
        <span className="row__sub">{info.data?.resetsAt ? resetLabel(info.data.resetsAt, now) : emptyLabel}</span>
      </div>
      <div className="row__meter">
        <Meter label={info.title} pct={pct} fraction={fraction} />
        {fraction != null ? (
          <span className="row__now" style={nowStyle(fraction)}>
            {nowLabel(fraction)}
          </span>
        ) : null}
      </div>
      <span className="row__pct">{pct != null ? `${Math.round(pct)}%` : '—'}</span>
    </div>
  )
}

/** Compacto: só a barra; o detalhe fica no tooltip e no nome lido pelo leitor de tela. */
function CompactRow({ info, emptyLabel, now }: Readonly<Omit<RowProps, 'nowLabel'>>) {
  const detail = usageDetail(info.title, info.data, now, emptyLabel)
  return <Meter label={detail} pct={percentOf(info.data)} fraction={fractionOf(info, now)} tooltip={detail} />
}

function startDrag(e: PointerEvent<HTMLDivElement>): void {
  e.currentTarget.setPointerCapture(e.pointerId)
  window.buddy.drag(true)
}
const endDrag = (): void => window.buddy.drag(false)

/** Luz "no ar": bolinha vermelha que pulsa devagar no canto do card. Parada com movimento reduzido, salvo se forçado. */
function OnAir({ meeting, forceMotion }: Readonly<{ meeting: MeetingState; forceMotion: boolean }>) {
  const label = meetingLabel(meeting)
  return <span className={forceMotion ? 'onair onair--force' : 'onair'} role="status" aria-label={label} title={label} />
}

interface CardProps {
  usage: UsageSnapshot
  locked: boolean
  now: number
  card: Rect
  compact: boolean
  /** Em reunião no Teams: mostra a luz "no ar" (também no compacto e com o boneco escondido). */
  meeting: MeetingState | null
  forceMotion: boolean
}

export function UsageCard({ usage, locked, now, card, compact, meeting, forceMotion }: Readonly<CardProps>) {
  const emptyLabel = usage.status === 'loading' ? 'Carregando…' : 'Sem dados'
  const notice = usageNotice(usage, now)
  const session: WindowInfo = { title: 'Sessão atual', data: usage.fiveHour, durationMs: FIVE_H }
  const week: WindowInfo = { title: 'Esta semana', data: usage.sevenDay, durationMs: WEEK }
  const style: CSSProperties = { left: card.x, top: card.y, width: card.w, height: card.h }

  let body
  if (notice?.kind === 'replace') {
    body = compact ? (
      <p className="notice__title" role="status" title={notice.text}>
        {notice.title}
      </p>
    ) : (
      <div className="notice" role="status">
        <span className="notice__title">{notice.title}</span>
        <span className="notice__text">{notice.text}</span>
      </div>
    )
  } else if (compact) {
    body = (
      <>
        {notice ? <span className="card__dot" role="status" aria-label={notice.text} title={notice.text} /> : null}
        <CompactRow info={session} emptyLabel={emptyLabel} now={now} />
        <CompactRow info={week} emptyLabel={emptyLabel} now={now} />
      </>
    )
  } else {
    body = (
      <>
        {notice ? (
          <p className="card__note" role="status">
            {notice.text}
          </p>
        ) : null}
        <UsageRow info={session} nowLabel={sessionNowLabel} emptyLabel={emptyLabel} now={now} />
        <UsageRow info={week} nowLabel={weekNowLabel} emptyLabel={emptyLabel} now={now} />
      </>
    )
  }

  return (
    <section className={compact ? 'card card--compact' : 'card'} style={style} aria-label="Uso do Claude" {...interactive}>
      {locked ? null : (
        <div
          className="grip"
          title="Arraste para mover"
          onPointerDown={startDrag}
          onPointerUp={endDrag}
          onLostPointerCapture={endDrag}
        />
      )}
      {meeting?.inMeeting ? <OnAir meeting={meeting} forceMotion={forceMotion} /> : null}
      {body}
    </section>
  )
}
