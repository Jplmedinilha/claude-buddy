import { createContext, useContext, useEffect, type CSSProperties, type PointerEvent, type ReactNode } from 'react'
import { strings, type Lang } from '../../../shared/i18n'
import { DEFAULT_ALERT } from '../../../shared/prefs'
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
  weekNowLabel,
  withAccount
} from '../format'
import { alwaysInteractive, interactive } from '../interactive'

/** Legenda de "agora" embaixo da marquinha, sem vazar pelas pontas da barra. */
function nowStyle(fraction: number): CSSProperties {
  if (fraction < 0.25) return { left: 0 }
  if (fraction > 0.75) return { right: 0 }
  return { left: `${fraction * 100}%`, transform: 'translateX(-50%)' }
}

export interface WindowInfo {
  title: string
  data: UsageWindow | null
  durationMs: number
}

export const percentOf = (data: UsageWindow | null): number | null => data?.utilization ?? null
export const fractionOf = (w: WindowInfo, now: number): number | null =>
  w.data?.resetsAt ? elapsedFraction(w.data.resetsAt, w.durationMs, now) : null

/** Acima de quanto (%) as barras ficam vermelhas: vem das configurações, para todas as barras (card e pílula). */
export const AlertLevel = createContext<number>(DEFAULT_ALERT)

/** A barra: preenchimento (vermelho acima do alerta) e a marquinha de "agora". */
export function Meter({
  label,
  pct,
  fraction,
  tooltip
}: Readonly<{ label: string; pct: number | null; fraction: number | null; tooltip?: string }>) {
  const alertAt = useContext(AlertLevel)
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
        className={pct != null && isHigh(pct, alertAt) ? 'bar__fill bar__fill--high' : 'bar__fill'}
        style={{ width: `${Math.min(100, Math.max(0, pct ?? 0))}%` }}
      />
      {fraction != null ? <div className="bar__now" style={{ left: `${fraction * 100}%` }} /> : null}
    </div>
  )
}

interface RowProps {
  info: WindowInfo
  nowLabel: (fraction: number, lang: Lang) => string
  emptyLabel: string
  now: number
  lang: Lang
}

function UsageRow({ info, nowLabel, emptyLabel, now, lang }: Readonly<RowProps>) {
  const pct = percentOf(info.data)
  const fraction = fractionOf(info, now)

  return (
    <div className="row">
      <div className="row__label">
        <span className="row__title">{info.title}</span>
        <span className="row__sub">{info.data?.resetsAt ? resetLabel(info.data.resetsAt, now, lang) : emptyLabel}</span>
      </div>
      <div className="row__meter">
        <Meter label={info.title} pct={pct} fraction={fraction} />
        {fraction != null ? (
          <span className="row__now" style={nowStyle(fraction)}>
            {nowLabel(fraction, lang)}
          </span>
        ) : null}
      </div>
      <span className="row__pct">{pct != null ? `${Math.round(pct)}%` : '—'}</span>
    </div>
  )
}

/** Compacto: só a barra; o detalhe (e a conta, se houver mais de uma) fica no tooltip e no nome lido pelo leitor de tela. */
function CompactRow({ info, emptyLabel, now, account, lang }: Readonly<Omit<RowProps, 'nowLabel'> & { account?: string }>) {
  const detail = withAccount(usageDetail(info.title, info.data, now, emptyLabel, lang), account, lang)
  return <Meter label={detail} pct={percentOf(info.data)} fraction={fractionOf(info, now)} tooltip={detail} />
}

/** Começa o arrasto da janela (o main segue o cursor até soltar). */
export function startDrag(e: PointerEvent<HTMLElement>): void {
  e.currentTarget.setPointerCapture(e.pointerId)
  window.buddy.drag(true)
}
export const endDrag = (): void => window.buddy.drag(false)

/** Luz "no ar": bolinha vermelha que pulsa devagar no canto do card. Parada com movimento reduzido, salvo se forçado. */
export function OnAir({ meeting, forceMotion, lang }: Readonly<{ meeting: MeetingState; forceMotion: boolean; lang: Lang }>) {
  const label = meetingLabel(meeting, lang)
  return <span className={forceMotion ? 'onair onair--force' : 'onair'} role="status" aria-label={label} title={label} />
}

/**
 * Aviso de que falta ligar a integração com o Claude Code. Clicar abre a janela de ativação. Funciona até no modo
 * click-through. `badge`: só um "!" na quina (compacto e faixa da barra de tarefas); senão, o texto no canto do card.
 */
export function SetupWarning({ badge, lang }: Readonly<{ badge: boolean; lang: Lang }>) {
  const t = strings(lang)
  // Some quando a integração liga, com o mouse em cima: sem o `pointerleave`, a janela ficaria segurando o mouse.
  useEffect(() => () => window.buddy.setAlwaysInteractive(false), [])
  return (
    <button
      type="button"
      className={badge ? 'setup setup--badge' : 'setup'}
      title={t.setupHint}
      aria-label={t.setupHint}
      onClick={() => window.buddy.setupIntegration()}
      {...alwaysInteractive}
    >
      {badge ? '!' : t.setupWarning}
    </button>
  )
}

interface CardProps {
  /** A barra do expediente (`null` = não aparece agora). */
  workday?: ReactNode
  usage: UsageSnapshot
  locked: boolean
  now: number
  card: Rect
  compact: boolean
  /** Em reunião no Teams: mostra a luz "no ar" (também no compacto e com o boneco escondido). */
  meeting: MeetingState | null
  forceMotion: boolean
  /** Falta ligar a integração com o Claude Code: mostra o aviso que abre a ativação. */
  setup: boolean
  lang: Lang
}

export function UsageCard({ workday, usage, locked, now, card, compact, meeting, forceMotion, setup, lang }: Readonly<CardProps>) {
  const t = strings(lang)
  const emptyLabel = usage.status === 'loading' ? t.loading : t.noData
  const notice = usageNotice(usage, now, lang)
  const session: WindowInfo = { title: t.session, data: usage.fiveHour, durationMs: FIVE_H }
  const week: WindowInfo = { title: t.week, data: usage.sevenDay, durationMs: WEEK }
  const style: CSSProperties = { left: card.x, top: card.y, width: card.w, height: card.h }
  const { account } = usage

  let body
  if (notice?.kind === 'replace') {
    body = compact ? (
      <p className="notice__title" role="status" title={withAccount(notice.text, account, lang)}>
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
        <CompactRow info={session} emptyLabel={emptyLabel} now={now} account={account} lang={lang} />
        <CompactRow info={week} emptyLabel={emptyLabel} now={now} account={account} lang={lang} />
      </>
    )
  } else {
    body = (
      <>
        <UsageRow info={session} nowLabel={sessionNowLabel} emptyLabel={emptyLabel} now={now} lang={lang} />
        <UsageRow info={week} nowLabel={weekNowLabel} emptyLabel={emptyLabel} now={now} lang={lang} />
      </>
    )
  }

  return (
    <section
      className={`${compact ? 'card card--compact' : 'card'}${workday ? ' card--workday' : ''}`}
      style={style}
      aria-label={withAccount(t.usage, account, lang)}
      {...interactive}
    >
      {locked ? null : (
        <div
          className="grip"
          title={t.dragToMove}
          onPointerDown={startDrag}
          onPointerUp={endDrag}
          onLostPointerCapture={endDrag}
        />
      )}
      {meeting?.inMeeting ? <OnAir meeting={meeting} forceMotion={forceMotion} lang={lang} /> : null}
      {account && !compact ? (
        <span className={meeting?.inMeeting ? 'card__account card__account--onair' : 'card__account'}>{account}</span>
      ) : null}
      {setup && compact ? <SetupWarning badge lang={lang} /> : null}
      {/* Nota de dados antigos e aviso da integração dividem o canto de cima; com a conta à esquerda, sobra menos espaço. */}
      {!compact && ((notice?.kind === 'note') || setup) ? (
        <div className={account ? 'card__top card__top--account' : 'card__top'}>
          {notice?.kind === 'note' ? (
            <p className="card__note" role="status" title={notice.text}>
              {notice.text}
            </p>
          ) : null}
          {setup ? <SetupWarning badge={false} lang={lang} /> : null}
        </div>
      ) : null}
      {body}
      {workday}
    </section>
  )
}
