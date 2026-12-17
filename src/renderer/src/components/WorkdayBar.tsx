import { useEffect, useRef, type CSSProperties } from 'react'
import { strings, type Lang } from '../../../shared/i18n'
import type { DayLabel, Workday } from '../../../shared/workday'
import { workdayText } from '../format'
import { paint } from '../sprites/draw'

/** O solzinho (7×7 pixels de arte) que marca o "agora" em cima da barra; depois da saída, vira lua. */
const SUN = ['...h...', '.h.s.h.', '..sss..', 'hsssssh', '..sss..', '.h.s.h.', '...h...'] as const
const MOON = ['..iww..', '.iw....', 'iw.....', 'iw.....', 'iw.....', '.iw....', '..iww..'] as const
const SUN_SIZE = 7
/** Pixels CSS por pixel de arte do sol: menor que os bonecos, para caber na linha. */
const SUN_SCALE = 2

/** Um desenho fixo: o canvas só é redesenhado quando troca de sol para lua. A posição muda por CSS. */
function Sun({ moon }: Readonly<{ moon: boolean }>) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const canvas = ref.current
    const ctx = canvas?.getContext('2d')
    if (!canvas || !ctx) return
    const px = Math.max(1, Math.round(SUN_SCALE * (window.devicePixelRatio || 1)))
    canvas.width = canvas.height = SUN_SIZE * px
    ctx.setTransform(px, 0, 0, px, 0, 0)
    ctx.imageSmoothingEnabled = false
    paint(ctx, { px: moon ? MOON : SUN, x: 0, y: 0 })
  }, [moon])
  return <canvas ref={ref} className="wbar__sun" aria-hidden="true" />
}

interface WorkdayBarProps {
  label: DayLabel
  /** De 0 a 1, da entrada à saída. */
  ratio: number
  workday: Workday
  compact: boolean
  lang: Lang
}

/**
 * A barra do expediente, embaixo das barras de uso: verde, enche da entrada até a saída, com o trecho do almoço mais
 * claro e o sol no "agora". Na hora extra, cheia e laranja, com a lua. No compacto, o texto vai para o tooltip.
 */
export function WorkdayBar({ label, ratio, workday, compact, lang }: Readonly<WorkdayBarProps>) {
  const t = strings(lang)
  const text = workdayText(label, lang)
  const overtime = label.kind === 'overtime'
  const fill = overtime ? 1 : ratio
  const span = workday.end - workday.start
  const lunch: CSSProperties | null =
    workday.lunch.enabled && !overtime
      ? {
          left: `${((workday.lunch.start - workday.start) / span) * 100}%`,
          width: `${((workday.lunch.end - workday.lunch.start) / span) * 100}%`
        }
      : null
  const moon = overtime || label.kind === 'done'
  return (
    <div className={compact ? 'wrow wrow--compact' : 'wrow'} title={compact ? text : undefined}>
      <div
        className={overtime ? 'wbar wbar--overtime' : 'wbar'}
        role="meter"
        aria-label={`${t.secWorkday}: ${text}`}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(fill * 100)}
      >
        <div className="wbar__fill" style={{ width: `${fill * 100}%` }} />
        {lunch ? <div className="wbar__lunch" style={lunch} /> : null}
        <div className="wbar__now" style={{ left: `${fill * 100}%` }}>
          <Sun moon={moon} />
        </div>
      </div>
      {compact ? null : <span className="wrow__text">{text}</span>}
    </div>
  )
}
