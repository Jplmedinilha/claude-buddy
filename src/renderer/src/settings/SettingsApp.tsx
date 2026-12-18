import { createContext, Fragment, useContext, useEffect, useId, useRef, useState, type FocusEvent, type ReactNode } from 'react'
import {
  FESTIVE_KINDS,
  festiveOn,
  isMoving,
  festiveWindow,
  pendingFestive,
  spanFrom,
  type FestiveKind,
  type FestivePrefs,
  type FestiveSpan
} from '../../../shared/festive'
import { matchesSearch } from '../../../shared/search'
import type { BuddyLife } from '../../../shared/life'
import {
  GUARD_GROUPS,
  GUARD_KINDS,
  GUARD_TEST_MAX,
  guardMissing,
  type GuardGroup,
  type GuardKind,
  type GuardMode,
  type GuardTestResult
} from '../../../shared/guard'
import { notesFor, spansOf, type NoteBlock } from '../../../shared/releaseNotes'
import { FittingRoom } from './FittingRoom'
import { PageVisible } from './pageVisible'
import { blocksHint, guardTestResult, wouldBlock } from './guardText'
import { PAGES, navMarks, type PageId } from './pages'
import {
  formatMinute,
  milestones,
  parseMinute,
  workdayError,
  type Minute,
  type Workday,
  type WorkdayError
} from '../../../shared/workday'
import { FLAG_SIZE, flagPixels } from '../../../shared/flags'
import { LANG_NAMES, LANGS, LOCALE, strings, type Lang, type Strings } from '../../../shared/i18n'
import {
  ALERT_LEVELS,
  BUDDY_LIMIT,
  LIGHT_BUDDIES,
  OPACITIES,
  THEMES,
  type BoolKey,
  type SettingChange,
  type SettingsView,
  type Theme,
  type WidgetMode
} from '../../../shared/prefs'

/** A bandeirinha do idioma, com os mesmos pixels da bandeja. */
function Flag({ lang }: Readonly<{ lang: Lang }>) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const ctx = ref.current?.getContext('2d')
    if (!ctx) return
    const image = ctx.createImageData(FLAG_SIZE, FLAG_SIZE)
    image.data.set(flagPixels(lang))
    ctx.putImageData(image, 0, 0)
  }, [lang])
  return <canvas ref={ref} className="flag" width={FLAG_SIZE} height={FLAG_SIZE} aria-hidden="true" />
}

interface Option<T> {
  value: T
  label: string
  icon?: ReactNode
}

/** Botões lado a lado, um marcado (um grupo de rádio). */
function Segmented<T extends string | number>({
  label,
  value,
  options,
  onChange
}: Readonly<{ label: string; value: T; options: Option<T>[]; onChange: (v: T) => void }>) {
  return (
    <div className="seg" role="radiogroup" aria-label={label}>
      {options.map((o) => (
        <button
          key={String(o.value)}
          type="button"
          role="radio"
          aria-checked={o.value === value}
          className="seg__item"
          onClick={() => o.value !== value && onChange(o.value)}
        >
          {o.icon}
          {o.label}
        </button>
      ))}
    </div>
  )
}

/** O texto da busca (vazio = sem busca). */
const SearchQuery = createContext('')
/** O título da seção bate com a busca: todas as linhas dela aparecem. */
const SectionMatched = createContext(false)

/** Uma linha: o nome e a explicação à esquerda, o controle à direita. Com busca, só aparece se o nome ou a explicação batem. */
function Row({
  label,
  hint,
  htmlFor,
  stack,
  error,
  children
}: Readonly<{
  label: string
  hint?: string
  htmlFor?: string
  stack?: boolean
  /** Erro da linha: vai dentro dela, embaixo, para aparecer e sumir junto com a linha na busca. */
  error?: { id: string; text: string }
  children: ReactNode
}>) {
  const query = useContext(SearchQuery)
  const sectionMatched = useContext(SectionMatched)
  if (query && !sectionMatched && !matchesSearch(query, label, hint)) return null
  return (
    // `stack`: o controle vai embaixo do texto, na largura toda (uma caixa de texto não cabe ao lado).
    <div className={`${stack ? 'srow srow--stack' : 'srow'}${error ? ' srow--error' : ''}`}>
      <div className="srow__text">
        {htmlFor ? (
          <label className="srow__label" htmlFor={htmlFor}>
            {label}
          </label>
        ) : (
          <span className="srow__label">{label}</span>
        )}
        {hint ? <span className="srow__hint">{hint}</span> : null}
      </div>
      <div className="srow__control">{children}</div>
      {error ? (
        <p className="field-error srow__error" id={error.id} role="alert">
          {error.text}
        </p>
      ) : null}
    </div>
  )
}

/** Um interruptor liga/desliga, com o nome na linha. */
function Toggle({
  label,
  hint,
  checked,
  onChange
}: Readonly<{ label: string; hint?: string; checked: boolean; onChange: (on: boolean) => void }>) {
  const id = useId()
  return (
    <Row label={label} hint={hint} htmlFor={id}>
      <input
        id={id}
        type="checkbox"
        role="switch"
        className="switch"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
      />
    </Row>
  )
}

/** Uma página das configurações. Sem busca só a atual aparece; com busca aparecem todas, e as linhas se filtram sozinhas. */
export function Page({ id, current, children }: Readonly<{ id: PageId; current: PageId; children: ReactNode }>) {
  const searching = useContext(SearchQuery) !== ''
  const visible = searching || id === current
  return (
    <div className="page" hidden={!visible}>
      <PageVisible.Provider value={visible}>{children}</PageVisible.Provider>
    </div>
  )
}

/** Um grupo de linhas. Sem nenhuma linha que bata com a busca, o CSS o esconde (`settings--searching`). */
function Section({ title, children }: Readonly<{ title: string; children: ReactNode }>) {
  const query = useContext(SearchQuery)
  const all = query !== '' && matchesSearch(query, title)
  return (
    <section className={all ? 'section section--all' : 'section'}>
      <h2 className="section__title">{title}</h2>
      <div className="section__body">
        <SectionMatched.Provider value={all}>{children}</SectionMatched.Provider>
      </div>
    </section>
  )
}

/**
 * A busca no alto da tela. `Ctrl+F` a põe em foco (como num navegador) e `Esc` limpa. Ela filtra pelo nome, pela
 * explicação e pelo título da seção, sem acento e sem diferença de maiúsculas.
 */
function SearchBox({ value, onChange, t }: Readonly<{ value: string; onChange: (v: string) => void; t: Strings }>) {
  const ref = useRef<HTMLInputElement>(null)
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') {
        e.preventDefault()
        ref.current?.focus()
        ref.current?.select()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])
  return (
    <div className="search" role="search">
      <input
        ref={ref}
        type="search"
        className="search__input"
        placeholder={t.searchPlaceholder}
        aria-label={t.searchLabel}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key !== 'Escape' || value === '') return
          e.preventDefault()
          onChange('')
        }}
      />
    </div>
  )
}

/** O menu das páginas, à esquerda. Durante a busca nenhuma está aberta (`current` vira `null`). */
function Nav({
  current,
  marks,
  titles,
  onPick,
  t
}: Readonly<{
  current: PageId | null
  marks: ReturnType<typeof navMarks>
  titles: Record<PageId, string>
  onPick: (id: PageId) => void
  t: Strings
}>) {
  return (
    <nav className="nav" aria-label={t.settingsNav}>
      {PAGES.map((id) => {
        const mark = marks[id]
        return (
          <button
            key={id}
            type="button"
            className="nav__item"
            aria-current={id === current ? 'page' : undefined}
            onClick={() => onPick(id)}
          >
            <span className="nav__label">{titles[id]}</span>
            {mark ? (
              <>
                <span className={`nav__mark nav__mark--${mark}`} aria-hidden="true">
                  {mark === 'warn' ? '⚠' : '●'}
                </span>
                <span className="sr-only">{mark === 'warn' ? t.navWarn : t.navNew}</span>
              </>
            ) : null}
          </button>
        )
      })}
    </nav>
  )
}

const THEME_LABEL = (t: Strings): Record<Theme, string> => ({ system: t.themeSystem, dark: t.themeDark, light: t.themeLight })
const MODE_LABEL = (t: Strings): Record<WidgetMode, string> => ({
  normal: t.modeNormal,
  compact: t.modeCompact,
  taskbar: t.modeTaskbar
})
const INTEGRATION_LABEL = (t: Strings): Record<SettingsView['integration'], string> => ({
  all: t.integrationAll,
  some: t.integrationSome,
  none: t.integrationNone
})

/** Um horário (`<input type="time">` de minuto em minuto). Apagado ou inválido, avisa com `null`. */
function TimeInput({
  label,
  value,
  disabled,
  invalid,
  onChange
}: Readonly<{ label: string; value: Minute; disabled?: boolean; invalid?: boolean; onChange: (m: Minute | null) => void }>) {
  return (
    <input
      type="time"
      step={60}
      className="time"
      aria-label={label}
      aria-invalid={invalid || undefined}
      value={formatMinute(value)}
      disabled={disabled}
      onChange={(e) => onChange(parseMinute(e.target.value))}
    />
  )
}

/** Rascunho das datas de uma festa, como o campo de data entrega ('AAAA-MM-DD', ou '' enquanto incompleto). */
type DateDraft = { start: string; end: string }

/**
 * As roupas festivas. A preferência é um objeto só: toda mudança parte do `view.festive` mais recente, então uma linha
 * nunca desfaz outra. Datas pela metade nunca são salvas: o que foi digitado fica no rascunho da festa (com o erro
 * embaixo) e só some quando a pessoa sai da linha com datas válidas, quando os campos voltam a mostrar o ano certo.
 */
function FestiveSection({ view, t }: Readonly<{ view: SettingsView; t: Strings }>) {
  const [drafts, setDrafts] = useState<Partial<Record<FestiveKind, DateDraft>>>({})
  const group = useRef<HTMLFieldSetElement>(null)
  const prefs = view.festive
  // O que valia por último, mesmo antes de o main responder: duas mudanças seguidas não desfazem uma à outra.
  const latest = useRef(prefs)
  useEffect(() => {
    latest.current = prefs
  }, [prefs])
  const commit = (next: FestivePrefs): void => {
    latest.current = next
    set({ key: 'festive', value: next })
  }
  const today = new Date()
  // O provador vale com tudo desligado, e o que foi aberto fica aberto quando a busca esconde a linha.
  const [fitting, setFitting] = useState<{ open: boolean; kind: FestiveKind }>(() => ({
    open: false,
    kind: festiveOn(new Date(), { ...view.festive, enabled: true, off: [] }) ?? 'christmas'
  }))
  const kindId = useId()
  const bad = (kind: FestiveKind): boolean => {
    const d = drafts[kind]
    return d !== undefined && spanFrom(kind, d.start, d.end) === null
  }
  const anyBad = FESTIVE_KINDS.some(bad)
  const edited = Object.keys(prefs.dates).length > 0 || anyBad

  // Digitar só muda o rascunho: o campo de data já entrega uma data inteira no primeiro dígito do dia ("1" de "15"), e
  // gravar ali guardaria uma data que a pessoa nunca escolheu. Grava-se ao sair da linha, ou ao fechar a tela.
  const edit = (kind: FestiveKind, field: 'start' | 'end', value: string): void => {
    setDrafts({ ...drafts, [kind]: { ...(drafts[kind] ?? festiveWindow(kind, prefs, today)), [field]: value } })
  }
  const draftsNow = useRef(drafts)
  draftsNow.current = drafts
  // Gravadas e ainda sem resposta do main: o rascunho segue nos campos até a preferência chegar, sem piscar a data antiga.
  const awaiting = useRef(new Map<FestiveKind, FestiveSpan | undefined>())
  useEffect(() => {
    const done = [...awaiting.current].filter(([k, span]) => JSON.stringify(prefs.dates[k]) === JSON.stringify(span))
    if (done.length === 0) return
    for (const [k] of done) awaiting.current.delete(k)
    setDrafts((d) => Object.fromEntries(Object.entries(d).filter(([k]) => !done.some(([x]) => x === k))))
  }, [prefs])
  /** Grava os rascunhos válidos de `kinds`, cada um sobre o que já foi pedido. Devolve os que não deram em nada. */
  const flush = (kinds: readonly FestiveKind[]): FestiveKind[] => {
    let now = latest.current
    const idle: FestiveKind[] = []
    for (const k of kinds) {
      const next = pendingFestive(k, draftsNow.current[k], now)
      if (next) {
        awaiting.current.set(k, next.dates[k])
        now = next
      } else if (draftsNow.current[k] && !bad(k)) idle.push(k)
    }
    if (now !== latest.current) commit(now)
    return idle
  }
  const leave = (kind: FestiveKind) => (e: FocusEvent<HTMLElement>): void => {
    if (e.currentTarget.contains(e.relatedTarget) || bad(kind)) return
    const idle = flush([kind])
    // Nada a gravar (só o ano mudou): os campos voltam já ao ano certo. Se gravou, esperam a resposta.
    if (idle.length > 0) setDrafts(({ [kind]: _gone, ...rest }) => rest)
  }
  // A tela fechou com o foco no campo: o rascunho válido ainda é gravado.
  useEffect(() => {
    const close = (): void => void flush(FESTIVE_KINDS)
    window.addEventListener('pagehide', close)
    return () => window.removeEventListener('pagehide', close)
  })
  const toggle = (kind: FestiveKind, on: boolean): void => {
    const now = latest.current
    commit({ ...now, off: on ? now.off.filter((k) => k !== kind) : [...now.off, kind] })
  }
  const reset = (): void => {
    setDrafts({})
    awaiting.current.clear()
    commit({ ...latest.current, dates: {} })
    // O botão some: o foco vai para o primeiro campo de data, em vez de se perder.
    group.current?.querySelector<HTMLElement>('input[type=date]')?.focus()
  }

  return (
    <Section title={t.secFestive}>
      <Toggle
        label={t.festive}
        hint={t.festiveHint}
        checked={prefs.enabled}
        onChange={(enabled) => commit({ ...latest.current, enabled })}
      />
      <Row label={t.fitting} hint={t.fittingHint} htmlFor={kindId} stack>
        <div className="inline">
          <select
            className="select"
            id={kindId}
            value={fitting.kind}
            onChange={(e) => setFitting({ ...fitting, kind: e.target.value as FestiveKind })}
          >
            {FESTIVE_KINDS.map((k) => (
              <option key={k} value={k}>
                {t.festiveKinds[k]}
              </option>
            ))}
          </select>
          <button
            type="button"
            className="btn"
            aria-expanded={fitting.open}
            onClick={() => setFitting({ ...fitting, open: !fitting.open })}
          >
            {fitting.open ? t.fittingClose : t.fittingOpen}
          </button>
        </div>
        {fitting.open ? (
          <FittingRoom kind={fitting.kind} forceMotion={view.forceMotion} label={t.fittingLabel(t.festiveKinds[fitting.kind])} />
        ) : null}
      </Row>
      <fieldset className="group" ref={group} disabled={!prefs.enabled}>
        {FESTIVE_KINDS.map((kind) => {
          const name = t.festiveKinds[kind]
          const shown = drafts[kind] ?? festiveWindow(kind, prefs, today)
          const invalid = bad(kind)
          return (
            <Fragment key={kind}>
              <Row
                label={name}
                hint={isMoving(kind) ? t.festiveMoving : t.festiveYearly}
                error={invalid ? { id: `festive-error-${kind}`, text: t.festiveError } : undefined}
              >
                <div className="inline" onBlur={leave(kind)}>
                  <input
                    type="date"
                    className="time"
                    aria-label={t.festiveStart(name)}
                    aria-invalid={invalid || undefined}
                    aria-describedby={invalid ? `festive-error-${kind}` : undefined}
                    value={shown.start}
                    onChange={(e) => edit(kind, 'start', e.target.value)}
                  />
                  <span className="srow__hint">–</span>
                  <input
                    type="date"
                    className="time"
                    aria-label={t.festiveEnd(name)}
                    aria-invalid={invalid || undefined}
                    aria-describedby={invalid ? `festive-error-${kind}` : undefined}
                    value={shown.end}
                    onChange={(e) => edit(kind, 'end', e.target.value)}
                  />
                  <input
                    type="checkbox"
                    role="switch"
                    className="switch"
                    aria-label={name}
                    checked={!prefs.off.includes(kind)}
                    onChange={(e) => toggle(kind, e.target.checked)}
                  />
                </div>
              </Row>
            </Fragment>
          )
        })}
        {edited ? (
          <div className="actions">
            <button type="button" className="btn" onClick={reset}>
              {t.festiveReset}
            </button>
          </div>
        ) : null}
      </fieldset>
    </Section>
  )
}

/** Segunda a domingo, como no calendário daqui; o `getDay()` começa no domingo. */
const WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0]

/**
 * O grupo do expediente. Os campos dependem uns dos outros (saída depois da entrada, almoço dentro do expediente): a tela
 * guarda um rascunho, mostra o erro embaixo do campo e só manda o expediente inteiro quando ele é válido.
 */
function WorkdaySection({ view, t }: Readonly<{ view: SettingsView; t: Strings }>) {
  const [draft, setDraft] = useState<Workday>(view.workday)
  const [badTime, setBadTime] = useState(false)
  const saved = JSON.stringify(view.workday)
  // O main mandou outro expediente (mudou e voltou): a tela acompanha.
  useEffect(() => {
    setDraft(JSON.parse(saved) as Workday)
    setBadTime(false)
  }, [saved])

  const error: WorkdayError | null = badTime ? 'type' : workdayError(draft)
  const change = (next: Workday): void => {
    setDraft(next)
    setBadTime(false)
    if (!workdayError(next)) set({ key: 'workday', value: next })
  }
  const time = (apply: (m: Minute) => Workday) => (m: Minute | null) => {
    if (m === null) setBadTime(true)
    else change(apply(m))
  }
  const off = !draft.enabled
  const marks = milestones({ ...draft, enabled: true })
  const errorText = error ? <p className="field-error" role="alert">{t.workdayErrors[error]}</p> : null
  const lunchError = error === 'lunch'

  return (
    <Section title={t.secWorkday}>
      <Toggle label={t.workdayShow} hint={t.workdayHint} checked={draft.enabled} onChange={(enabled) => change({ ...draft, enabled })} />
      <fieldset className="group" disabled={off}>
        <Row label={t.workStart}>
          <div className="inline">
            <TimeInput label={t.workStart} value={draft.start} invalid={error === 'order'} onChange={time((start) => ({ ...draft, start }))} />
            <span className="srow__label">{t.workEnd}</span>
            <TimeInput label={t.workEnd} value={draft.end} invalid={error === 'order'} onChange={time((end) => ({ ...draft, end }))} />
          </div>
        </Row>
        {error && !lunchError ? errorText : null}
        <Row label={t.workDays}>
          <div className="days" role="group" aria-label={t.workDays}>
            {WEEK_ORDER.map((d) => {
              const on = draft.days.includes(d)
              return (
                <button
                  key={d}
                  type="button"
                  className="day"
                  aria-pressed={on}
                  aria-label={t.dayNames[d]}
                  title={t.dayNames[d]}
                  onClick={() => change({ ...draft, days: on ? draft.days.filter((x) => x !== d) : [...draft.days, d].sort((a, b) => a - b) })}
                >
                  {t.dayLetters[d]}
                </button>
              )
            })}
          </div>
        </Row>
        <Row label={t.lunch}>
          <div className="inline">
            <TimeInput
              label={`${t.lunch}: ${t.lunchStart}`}
              value={draft.lunch.start}
              disabled={!draft.lunch.enabled}
              invalid={lunchError}
              onChange={time((start) => ({ ...draft, lunch: { ...draft.lunch, start } }))}
            />
            <span className="srow__hint">–</span>
            <TimeInput
              label={`${t.lunch}: ${t.lunchEnd}`}
              value={draft.lunch.end}
              disabled={!draft.lunch.enabled}
              invalid={lunchError}
              onChange={time((end) => ({ ...draft, lunch: { ...draft.lunch, end } }))}
            />
            <input
              type="checkbox"
              role="switch"
              className="switch"
              aria-label={t.lunch}
              checked={draft.lunch.enabled}
              onChange={(e) => change({ ...draft, lunch: { ...draft.lunch, enabled: e.target.checked } })}
            />
          </div>
        </Row>
        {lunchError ? errorText : null}
        <Toggle label={t.fireworks} checked={draft.fireworks} onChange={(fireworks) => change({ ...draft, fireworks })} />
        <Toggle label={t.celebrate} checked={draft.celebrate} onChange={(celebrate) => change({ ...draft, celebrate })} />
        {draft.fireworks || draft.celebrate ? (
          <Row label={t.timeList(marks.map((m) => formatMinute(m.at)))} hint={view.taskbar ? t.previewShowStrip : undefined}>
            <button type="button" className="btn" disabled={!!error} onClick={() => window.buddy.settingsAction('previewShow')}>
              {t.previewShow}
            </button>
          </Row>
        ) : null}
        <Toggle label={t.overtime} hint={t.overtimeHint} checked={draft.overtime} onChange={(overtime) => change({ ...draft, overtime })} />
      </fieldset>
    </Section>
  )
}

/**
 * O filtro de dados pessoais e, com ele ligado, um interruptor por tipo de dado. Conta sem o filtro e filtro sem tipo
 * nenhum viram avisos em destaque: nos dois casos ele parece ligado, mas um prompt com dado pessoal passaria.
 */
function GuardRows({ view, t }: Readonly<{ view: SettingsView; t: Strings }>) {
  const { guard } = view
  const missing = guardMissing(guard.enabled, view.guardAccounts)
  const kind = (k: GuardKind, on: boolean): GuardKind[] => GUARD_KINDS.filter((x) => (x === k ? on : guard.kinds.includes(x)))
  return (
    <>
      <Toggle
        label={t.guard}
        hint={t.guardHint}
        checked={guard.enabled}
        onChange={(enabled) => set({ key: 'guard', value: { ...guard, enabled } })}
      />
      {missing.length > 0 ? (
        <div className="note note--warn" role="alert">
          <span>⚠ {t.guardMissing(missing.map((a) => a.label).join(', '))}</span>
          <div>
            <button type="button" className="btn" onClick={() => window.buddy.settingsAction('retryGuard')}>
              {t.guardRetry}
            </button>
          </div>
        </div>
      ) : null}
      {/* Com uma conta só, o aviso acima já diz tudo. */}
      {guard.enabled && view.guardAccounts.length > 1
        ? view.guardAccounts.map((a) => (
            <Row key={a.dir} label={a.label} hint={a.dir}>
              <span className={a.installed ? 'status status--ok' : 'status status--warn'}>
                {a.installed ? t.guardAccountOk : t.guardAccountMissing}
              </span>
            </Row>
          ))
        : null}
      {guard.enabled
        ? GROUP_ORDER.map((group) => (
            <div key={group} className="group">
              <h3 className="subhead">{groupTitle(group, t)}</h3>
              {GUARD_GROUPS[group].map((k) => (
                <Toggle
                  key={k}
                  label={t.guardKinds[k]}
                  hint={t.guardKindHints[k]}
                  checked={guard.kinds.includes(k)}
                  onChange={(on) => set({ key: 'guard', value: { ...guard, kinds: kind(k, on) } })}
                />
              ))}
            </div>
          ))
        : null}
      {guard.enabled && guard.kinds.length === 0 ? (
        <p className="note note--warn" role="alert">
          ⚠ {t.guardNoKinds}
        </p>
      ) : null}
      {guard.enabled ? (
        <>
          <Row label={t.guardMode} hint={t.guardModeHint}>
            <Segmented<GuardMode>
              label={t.guardMode}
              value={guard.mode}
              options={[
                { value: 'context', label: t.guardModeContext },
                { value: 'strict', label: t.guardModeStrict }
              ]}
              onChange={(mode) => set({ key: 'guard', value: { ...guard, mode } })}
            />
          </Row>
          <Toggle
            label={t.guardRedact}
            hint={t.guardRedactHint}
            checked={guard.redact}
            onChange={(redact) => set({ key: 'guard', value: { ...guard, redact } })}
          />
          <Toggle
            label={t.guardReview}
            hint={t.guardReviewHint}
            checked={guard.review}
            onChange={(review) => set({ key: 'guard', value: { ...guard, review } })}
          />
          <Toggle
            label={t.guardFiles}
            hint={t.guardFilesHint}
            checked={guard.files}
            onChange={(files) => set({ key: 'guard', value: { ...guard, files } })}
          />
        </>
      ) : null}
      <GuardTest view={view} t={t} />
      <Row label={t.guardBlocks} hint={blocksHint(view.guardBlocks, t)}>
        <output className="count">{view.guardBlocks.total}</output>
      </Row>
    </>
  )
}

const GROUP_ORDER: readonly GuardGroup[] = ['personal', 'sensitive', 'minors']

const groupTitle = (group: GuardGroup, t: Strings): string =>
  ({ personal: t.guardGroupPersonal, sensitive: t.guardGroupSensitive, minors: t.guardGroupMinors })[group]

/**
 * "Testar um texto": o main roda a detecção do próprio hook e devolve os tipos achados e, se fosse barrado, a versão
 * mascarada e o código "eu revisei". O texto fica só neste componente (não vai para as preferências nem para log nenhum)
 * e some ao fechar a tela.
 */
function GuardTest({ view, t }: Readonly<{ view: SettingsView; t: Strings }>) {
  const id = useId()
  const [text, setText] = useState('')
  const [result, setResult] = useState<GuardTestResult | null | 'error'>(null)
  useEffect(() => {
    if (text.trim() === '') {
      setResult(null)
      return
    }
    let current = true
    // Espera a pessoa parar de digitar: um pedido por pausa, não por tecla.
    const timer = setTimeout(() => {
      void window.buddy.guardTest(text).then(
        (r) => current && setResult(r ?? 'error'),
        () => current && setResult('error')
      )
    }, 250)
    return () => {
      current = false
      clearTimeout(timer)
    }
    // O modo e os tipos mudam o resultado: testa de novo com a preferência nova.
  }, [text, view.guard])
  const found = result !== null && result !== 'error' ? result.found : null
  const blocked = found !== null && wouldBlock(found, view.guard)
  return (
    <Row label={t.guardTest} hint={t.guardTestHint} htmlFor={id} stack>
      <textarea
        id={id}
        className="textarea"
        rows={3}
        maxLength={GUARD_TEST_MAX}
        spellCheck={false}
        placeholder={t.guardTestPlaceholder}
        value={text}
        onChange={(e) => setText(e.target.value)}
      />
      {result === null ? null : (
        <span className={blocked ? 'test-result test-result--blocked' : 'test-result'} role="status">
          {found === null ? t.guardTestError : guardTestResult(found, view.guard, t)}
        </span>
      )}
      {blocked && result !== 'error' && result?.redacted ? (
        <>
          <span className="test-result">{t.guardTestRedacted}</span>
          <pre className="test-redacted">{result.redacted}</pre>
          {result.code ? <span className="test-result">{t.guardTestCode(result.code)}</span> : null}
        </>
      ) : null}
    </Row>
  )
}

/** A rotina dos bonecos: videogame e cerveja, chapéu, suor, festa, cochilo, alongamento e clique. */
function LifeRows({ view, t }: Readonly<{ view: SettingsView; t: Strings }>) {
  const { life } = view
  const put = (patch: Partial<BuddyLife>): void => set({ key: 'life', value: { ...life, ...patch } })
  const toggle = (key: Exclude<keyof BuddyLife, 'beerAt'>, label: string, hint?: string) => (
    <Toggle label={label} hint={hint} checked={life[key]} onChange={(on) => put({ [key]: on } as Partial<BuddyLife>)} />
  )
  return (
    <>
      <Row label={t.games}>
        <div className="inline">
          <TimeInput label={t.gamesTime} value={life.beerAt} disabled={!life.games} onChange={(m) => m !== null && put({ beerAt: m })} />
          <input
            type="checkbox"
            role="switch"
            className="switch"
            aria-label={t.games}
            checked={life.games}
            onChange={(e) => put({ games: e.target.checked })}
          />
        </div>
      </Row>
      {toggle('fridayHat', t.fridayHat)}
      {toggle('sweat', t.sweat)}
      {toggle('resetParty', t.resetParty)}
      {toggle('nap', t.nap, t.napHint)}
      {toggle('stretch', t.stretch)}
      {toggle('poke', t.poke, view.clickThrough ? `⚠ ${t.pokeHint}` : t.pokeHint)}
    </>
  )
}

/** As notas desta versão, embutidas no app (nada é baixado). */
const NOTE_FILES = import.meta.glob<string>('../../../../release-notes/*.md', { query: '?raw', import: 'default', eager: true })

function Spans({ text }: Readonly<{ text: string }>) {
  return (
    <>
      {spansOf(text).map((s, i) => (s.bold ? <strong key={i}>{s.text}</strong> : <span key={i}>{s.text}</span>))}
    </>
  )
}

/** Os blocos das notas como elementos (nunca HTML cru): títulos, listas e parágrafos. */
function Notes({ blocks }: Readonly<{ blocks: NoteBlock[] }>) {
  const out: ReactNode[] = []
  let items: NoteBlock[] = []
  const flush = (): void => {
    if (items.length === 0) return
    out.push(
      <ul key={`ul${out.length}`}>
        {items.map((b, i) => (
          <li key={i}>
            <Spans text={b.text} />
          </li>
        ))}
      </ul>
    )
    items = []
  }
  for (const b of blocks) {
    if (b.kind === 'item') {
      items.push(b)
      continue
    }
    flush()
    out.push(
      b.kind === 'heading' ? (
        <h3 key={out.length}>
          <Spans text={b.text} />
        </h3>
      ) : (
        <p key={out.length}>
          <Spans text={b.text} />
        </p>
      )
    )
  }
  flush()
  return <>{out}</>
}

/** "Novidades da X.Y.Z", destacada na primeira abertura depois de atualizar. */
function News({ view, t, highlight }: Readonly<{ view: SettingsView; t: Strings; highlight: boolean }>) {
  const ref = useRef<HTMLDivElement>(null)
  const blocks = notesFor(NOTE_FILES, view.version, view.lang)
  useEffect(() => {
    if (highlight) ref.current?.scrollIntoView({ block: 'start' })
  }, [highlight])
  if (blocks.length === 0) return null
  return (
    <div ref={ref} className={highlight ? 'news news--new' : 'news'}>
      <h3 className="news__title">{t.news(view.version)}</h3>
      <Notes blocks={blocks} />
      <button type="button" className="link" onClick={() => window.buddy.settingsAction('openReleases')}>
        {t.allVersions}
      </button>
    </div>
  )
}

/** A seção de versões: a preferência, o "Procurar agora" com o resultado na própria tela, e instalar ou baixar. */
function Updates({ view, t, highlight }: Readonly<{ view: SettingsView; t: Strings; highlight: boolean }>) {
  const [result, setResult] = useState<{ message: string; detail?: string; error: boolean } | null>(null)
  const [busy, setBusy] = useState(false)
  const { updates } = view
  const { status, version } = updates.state
  const check = async (): Promise<void> => {
    setBusy(true)
    setResult(null)
    try {
      setResult(await window.buddy.checkUpdates())
    } finally {
      setBusy(false)
    }
  }
  const checking = busy || status === 'checking'
  return (
    <Section title={t.secUpdates}>
      <Row label={t.version(view.version)} hint={updates.packaged ? t.updatesHint : t.devNoUpdates}>
        <button
          type="button"
          className="btn"
          disabled={!updates.packaged || checking || status === 'downloading'}
          onClick={() => void check()}
        >
          {checking ? t.checking : status === 'downloading' && version ? t.downloading(version) : t.checkNow}
        </button>
      </Row>
      {result ? (
        <p className={result.error ? 'note note--warn' : 'note'} role="status">
          {result.message}
          {result.detail ? <span className="note__detail">{result.detail}</span> : null}
        </p>
      ) : null}
      {status === 'ready' && version && !updates.manual ? (
        <div className="actions">
          <button type="button" className="btn btn--primary" onClick={() => window.buddy.settingsAction('installUpdate')}>
            {t.installVersion(version)}
          </button>
        </div>
      ) : null}
      {status === 'available' && version && updates.manual ? (
        <div className="actions">
          <button type="button" className="btn btn--primary" onClick={() => window.buddy.settingsAction('openRelease')}>
            {t.downloadVersion(version)}
          </button>
        </div>
      ) : null}
      {updates.packaged ? (
        <Toggle label={t.checkUpdates} checked={updates.enabled} onChange={(v) => set({ key: 'checkUpdates', value: v })} />
      ) : null}
      <News view={view} t={t} highlight={highlight} />
    </Section>
  )
}

const set = (change: SettingChange): void => window.buddy.set(change)
const setBool = (key: BoolKey) => (value: boolean) => set({ key, value })

/** A tela de configurações (\`#settings\`): mostra o que o main manda e pede cada mudança a ele. */
export function SettingsApp() {
  const [view, setView] = useState<SettingsView | null>(null)
  /** Abriu depois de atualizar: as novidades ficam destacadas enquanto esta janela estiver aberta. */
  const [highlight, setHighlight] = useState(false)
  const [search, setSearch] = useState('')
  /** Começa em "Geral", ou em "Versões" se a primeira vista traz novidades para mostrar. */
  const [openPage, setOpenPage] = useState<PageId | null>(null)
  const contentRef = useRef<HTMLDivElement>(null)
  const accountId = useId()
  const maxId = useId()
  const displayId = useId()

  useEffect(() => {
    const off = window.buddy.onSettings((v) => {
      setView(v)
      setOpenPage((p) => p ?? (v.newsHighlight ? 'updates' : 'general'))
      if (v.newsHighlight) setHighlight(true)
    })
    window.buddy.settingsReady()
    return off
  }, [])

  useEffect(() => {
    if (!view) return
    const t = strings(view.lang)
    document.documentElement.lang = LOCALE[view.lang]
    document.documentElement.dataset.theme = view.resolvedTheme
    document.title = t.settingsTitle
  }, [view])

  if (!view) return null
  const t = strings(view.lang)
  const query = search.trim()
  const current: PageId = openPage ?? 'general'
  const titles: Record<PageId, string> = {
    general: t.secGeneral,
    widget: t.secWidget,
    buddies: t.secBuddies,
    festive: t.secFestive,
    workday: t.secWorkday,
    account: t.secAccount,
    security: t.secSecurity,
    updates: t.secUpdates
  }
  const pick = (id: PageId): void => {
    setSearch('')
    setOpenPage(id)
    contentRef.current?.scrollTo(0, 0)
  }

  const screen = (
    <main className={query ? 'settings settings--searching' : 'settings'}>
      <Nav current={query ? null : current} marks={navMarks(view)} titles={titles} onPick={pick} t={t} />
      <div className="settings__content" ref={contentRef}>
        <h1 className="settings__title">{t.settingsTitle}</h1>
        <SearchBox value={search} onChange={setSearch} t={t} />
        <p className="search-empty" role="status">
          {t.searchEmpty(query)}
        </p>

        <Page id="general" current={current}>
          <Section title={t.secGeneral}>
            <Row label={t.language}>
              <Segmented
                label={t.language}
                value={view.lang}
                options={LANGS.map((l) => ({ value: l, label: LANG_NAMES[l], icon: <Flag lang={l} /> }))}
                onChange={(value) => set({ key: 'lang', value })}
              />
            </Row>
            <Row label={t.theme}>
              <Segmented
                label={t.theme}
                value={view.theme}
                options={THEMES.map((value) => ({ value, label: THEME_LABEL(t)[value] }))}
                onChange={(value) => set({ key: 'theme', value })}
              />
            </Row>
            <Toggle label={t.startWithWindows} checked={view.startWithWindows} onChange={setBool('startWithWindows')} />
          </Section>
        </Page>

        <Page id="widget" current={current}>
          <Section title={t.secWidget}>
            <Row label={t.mode}>
              <Segmented
                label={t.mode}
                value={view.mode}
                options={(['normal', 'compact', 'taskbar'] as const).map((value) => ({ value, label: MODE_LABEL(t)[value] }))}
                onChange={(value) => set({ key: 'mode', value })}
              />
            </Row>
            {view.mode === 'taskbar' && view.displays.length > 1 ? (
              <Row label={t.taskbarDisplay} hint={t.taskbarDisplayHint} htmlFor={displayId}>
                <select
                  id={displayId}
                  className="select"
                  value={view.taskbarDisplay}
                  onChange={(e) => set({ key: 'taskbarDisplay', value: Number(e.target.value) })}
                >
                  {view.displays.map((d) => (
                    <option key={d.id} value={d.id}>
                      {t.displayName(d.n, d.label, d.width, d.height, d.primary)}
                    </option>
                  ))}
                </select>
              </Row>
            ) : null}
            <Toggle
              label={t.clickThrough}
              hint={t.clickThroughHint}
              checked={view.clickThrough}
              onChange={setBool('clickThrough')}
            />
            <Toggle label={t.lock} checked={view.locked} onChange={setBool('locked')} />
            <Row label={t.opacity}>
              <Segmented
                label={t.opacity}
                value={view.opacity}
                options={OPACITIES.map((value) => ({ value, label: `${value * 100}%` }))}
                onChange={(value) => set({ key: 'opacity', value })}
              />
            </Row>
            <Row label={t.alertAt} hint={t.alertHint}>
              <Segmented
                label={t.alertAt}
                value={view.alertAt}
                options={ALERT_LEVELS.map((value) => ({ value, label: `${value}%` }))}
                onChange={(value) => set({ key: 'alertAt', value })}
              />
            </Row>
            <Toggle label={t.notify} hint={t.notifyHint} checked={view.notify} onChange={setBool('notify')} />
          </Section>
        </Page>

        <Page id="buddies" current={current}>
          <Section title={t.secBuddies}>
            <Toggle label={t.showBuddies} checked={!view.hideBuddy} onChange={(on) => set({ key: 'hideBuddy', value: !on })} />
            <Row label={t.maxBuddies} hint={t.maxBuddiesHint} htmlFor={maxId}>
              <div className="range">
                <input
                  id={maxId}
                  type="range"
                  min={1}
                  max={BUDDY_LIMIT}
                  step={1}
                  value={view.maxBuddies}
                  disabled={view.hideBuddy}
                  onChange={(e) => set({ key: 'maxBuddies', value: Number(e.target.value) })}
                />
                <output htmlFor={maxId} className="range__value">
                  {view.maxBuddies}
                </output>
              </div>
            </Row>
            {view.maxBuddies > LIGHT_BUDDIES && !view.hideBuddy ? (
              <p className="note note--warn" role="status">
                ⚠ {t.maxBuddiesWarning}
              </p>
            ) : null}
            <Toggle label={t.forceMotion} hint={t.forceMotionHint} checked={view.forceMotion} onChange={setBool('forceMotion')} />
            <Toggle label={t.music} hint={t.musicHint} checked={view.music} onChange={setBool('music')} />
            <Toggle label={t.meeting} hint={t.meetingHint} checked={view.meeting} onChange={setBool('meeting')} />
          </Section>
          <Section title={t.secLife}>
            <LifeRows view={view} t={t} />
          </Section>
        </Page>

        <Page id="festive" current={current}>
          <FestiveSection view={view} t={t} />
        </Page>

        <Page id="workday" current={current}>
          <WorkdaySection view={view} t={t} />
        </Page>

        <Page id="account" current={current}>
          <Section title={t.secAccount}>
            <Row label={t.account} htmlFor={accountId}>
              <div className="inline">
                {view.accounts.length > 0 ? (
                  <select
                    id={accountId}
                    className="select"
                    value={view.account ?? ''}
                    onChange={(e) => set({ key: 'account', value: e.target.value })}
                  >
                    {view.accounts.map((a) => (
                      <option key={a.dir} value={a.dir} title={a.dir}>
                        {view.accounts.filter((b) => b.label === a.label).length > 1 ? `${a.label} (${a.dir})` : a.label}
                      </option>
                    ))}
                  </select>
                ) : (
                  <span className="srow__hint">{t.noAccountFound}</span>
                )}
                <button type="button" className="btn" onClick={() => window.buddy.settingsAction('addAccount')}>
                  {t.addFolder}
                </button>
              </div>
            </Row>
            <Toggle
              label={t.integration}
              hint={`${INTEGRATION_LABEL(t)[view.integration]}. ${t.integrationHint}`}
              checked={view.integration === 'all'}
              onChange={setBool('integration')}
            />
          </Section>
        </Page>

        <Page id="security" current={current}>
          <Section title={t.secSecurity}>
            <GuardRows view={view} t={t} />
          </Section>
        </Page>

        <Page id="updates" current={current}>
          <Updates view={view} t={t} highlight={highlight} />
        </Page>
      </div>
    </main>
  )
  // As linhas e as seções leem a busca daqui (`Row`, `Section`).
  return <SearchQuery.Provider value={query}>{screen}</SearchQuery.Provider>
}
