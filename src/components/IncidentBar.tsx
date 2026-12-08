import { useEffect, useRef } from 'react'
import gsap from 'gsap'
import { useSimNow } from '../sim/clock'
import { PHASES, PHASE_LABEL, type Incident, type Phase } from '../sim/incident'
import { useSim } from '../sim/store'
import { durText, hhmm, inText } from '../lib/format'
import { Icon } from './Icon'
import { SkipButton } from './SkipButton'
import s from './IncidentBar.module.css'

const ICON: Record<Phase, 'alert' | 'uplink' | 'check'> = {
  detected: 'alert',
  queued: 'alert',
  uplink: 'uplink',
  onboard: 'uplink',
  recovering: 'uplink',
  resolved: 'check',
}

/** How long the resolved state stays before the bar closes and the toast takes over. */
const CLOSE_AFTER_MS = 1800

/**
 * Where the incident stands. Done steps carry a check and their time, the current one is lit
 * in the bar's tone, and the leg to the next step fills as the phase runs; planned steps show
 * when they are due.
 */
function Steps({ n, now, labels }: { n: Incident; now: number; labels: boolean }) {
  const cur = PHASES.indexOf(n.phase)
  return (
    <ol className={`${s.steps} ${labels ? s.stepsLabelled : ''}`} aria-label="Incident progress">
      {PHASES.map((p, i) => {
        const state = i < cur || (p === 'resolved' && i === cur) ? 'done' : i === cur ? 'current' : 'next'
        const at = n.at[p]
        const time = at == null ? '' : at > now ? `${p === 'resolved' ? '~' : ''}${hhmm(at)}` : hhmm(at)
        return (
          <li key={p} className={s.step} data-state={state} title={`${PHASE_LABEL[p]}${time ? ` · ${time}` : ''}`}>
            {i > 0 && (
              <span className={s.seg} data-leg={i <= cur ? 'done' : i === cur + 1 ? 'current' : 'next'}>
                <span className={s.segFill} style={{ transform: `scaleX(${i <= cur ? 1 : i === cur + 1 ? n.progress : 0})` }} />
              </span>
            )}
            <span className={s.dot}>{labels && state === 'done' && <Icon name="check" size={9} />}</span>
            {labels && (
              <span className={s.stepText}>
                <span className={s.stepLabel}>{PHASE_LABEL[p]}</span>
                <span className={s.stepTime}>{time || '—'}</span>
              </span>
            )}
          </li>
        )
      })}
    </ol>
  )
}

/**
 * One incident from detection to recovery. Floating on Overview; a tracker at the top of the
 * Telemetry and Control screens of the craft concerned, so the result of a command can be
 * followed where it was sent. Each phase says what is happening and offers the next step;
 * once the value is back in range the bar closes itself and a toast confirms it.
 */
export function IncidentBar({ incident: n, variant, onDismiss }: { incident: Incident; variant: 'float' | 'inline'; onDismiss: (key: string) => void }) {
  const ref = useRef<HTMLDivElement>(null)
  const tab = useSim((st) => st.tab)
  const speedIx = useSim((st) => st.speedIx)
  // on Control with the fix already in the composer, the composer is the place to send it
  const composing = useSim((st) => st.tab === 'control' && st.selectedId === n.satId && st.picked === n.cmd.key)
  const now = useSimNow(4)
  const inline = variant === 'inline'

  const close = () => {
    const el = ref.current
    if (!el) return onDismiss(n.key)
    gsap.killTweensOf(el)
    if (inline)
      // fold away and give the screen its space back, gap included
      gsap.to(el, { height: 0, paddingTop: 0, paddingBottom: 0, marginBottom: -18, opacity: 0, duration: 0.55, ease: 'power3.inOut', onComplete: () => onDismiss(n.key) })
    else gsap.to(el, { opacity: 0, y: -8, duration: 0.35, ease: 'power2.in', onComplete: () => onDismiss(n.key) })
  }

  // a new phase slides its text in
  useEffect(() => {
    const el = ref.current?.querySelectorAll('[data-phase]')
    if (el?.length) gsap.fromTo(el, { opacity: 0, y: 5 }, { opacity: 1, y: 0, duration: 0.45, stagger: 0.05, ease: 'power2.out', overwrite: true, clearProps: 'opacity,transform' })
  }, [n.phase])
  // resolved: hold the check for a moment, then step aside for the toast
  useEffect(() => {
    if (n.phase !== 'resolved') return
    const id = setTimeout(close, CLOSE_AFTER_MS)
    return () => clearTimeout(id)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [n.phase])

  const { name, cmd, fix, times, metric: m, eta } = n
  const val = Number.isFinite(m.value) ? `${m.value.toFixed(1)} ${m.unit}` : '—'
  const limit = `${m.limit} ${m.unit}`
  const nominal = n.kind === 'thermal' ? `below ${limit}` : `above ${limit}`
  const out = n.kind === 'thermal' ? m.value > m.limit : m.value < m.limit
  // the floating bar carries the reading in its text; the tracker shows it on its own
  const what = inline ? '' : n.kind === 'thermal' ? `${val} · ` : `${m.label} ${val} · `

  const watch = () => {
    useSim.getState().select(n.satId)
    useSim.getState().setTab('telemetry')
  }
  const onTelemetry = tab === 'telemetry'
  const uplinkIn = times ? times.uplink - now : 0

  let title = ''
  let body = ''
  let actions: React.ReactNode = null
  switch (n.phase) {
    case 'detected':
      title = `${n.kind === 'thermal' ? 'Thermal drift' : n.kind === 'power' ? 'Low battery' : 'Weak link'} · ${name}`
      body = `${what}${inline ? `${n.kind === 'thermal' ? 'Above' : 'Below'} nominal for ${durText(now - n.at.detected!)}, since ${hhmm(n.at.detected!)}` : `nominal ${nominal}`}`
      actions = (
        <>
          {!onTelemetry && (
            <button className={s.ghost} onClick={watch}>
              Inspect
            </button>
          )}
          {!composing && (
            <button className={s.action} onClick={() => useSim.getState().prepare(n.satId, cmd.key)}>
              {cmd.name}
            </button>
          )}
        </>
      )
      break
    case 'queued':
      title = `Fix queued · ${name}`
      body = `${inline ? `${cmd.name} · uplink via ${fix!.station} ${hhmm(times!.uplink)}, ` : 'Uplink '}${inText(uplinkIn)}${eta ? ` · nominal by ~${hhmm(eta)}` : ''}`
      actions = <SkipButton at={times!.uplink} now={now} className={s.action} />
      break
    case 'uplink':
      title = `Uplinking · ${name}`
      body = `${cmd.name} via ${fix!.station}`
      break
    case 'onboard':
      title = `Executing on board · ${name}`
      body = `${cmd.name} · done in ${Math.max(1, Math.ceil((times!.done - now) / 1000))} s${eta ? ` · nominal by ~${hhmm(eta)}` : ''}`
      break
    case 'recovering':
      title = `${n.kind === 'thermal' ? 'Cooling down' : 'Recovering'} · ${name}`
      body = `${what}${inline ? 'Heading ' : '→ '}${nominal}${eta ? ` by ${hhmm(eta)}, about ${inText(eta - now).replace(/^in /, '')}` : ''}`
      if (speedIx < 2)
        actions = (
          <button className={s.action} onClick={() => useSim.getState().setSpeedIx(2)}>
            Watch at 100×
          </button>
        )
      break
    case 'resolved':
      title = `Back to nominal · ${name}`
      body = `${what}${eta ? `Nominal since ${hhmm(eta)} · ` : ''}${cmd.name} at ${hhmm(times!.done)}`
      break
  }
  // from Overview or Control, the result is one click away
  if (!onTelemetry && n.phase !== 'detected')
    actions = (
      <>
        {actions}
        {inline ? (
          <button className={s.ghost} onClick={watch}>
            <Icon name="chart" size={13} />
            Telemetry
          </button>
        ) : (
          <button className={`${s.ghost} ${s.iconOnly}`} onClick={watch} title="Open telemetry" aria-label="Open telemetry">
            <Icon name="chart" size={15} />
          </button>
        )}
      </>
    )

  const tone = n.phase === 'resolved' ? s.done : n.phase === 'detected' || n.phase === 'queued' ? '' : s.live
  return (
    <div
      ref={ref}
      className={`${inline ? s.inline : `panel ${s.float}`} ${s.bar} ${tone}`}
      {...(inline ? { 'data-incident': '' } : { 'data-anim': 'alert', 'data-part': 'alert' })}
    >
      {/* screen readers hear each phase once; the countdowns in the body would repeat every tick */}
      <span className="sr-only" role="status">
        {title}
      </span>
      <span className={s.icon} data-phase>
        <Icon name={ICON[n.phase]} size={15} />
      </span>
      <div className={s.text} data-phase>
        <span className={s.title}>{title}</span>
        <span className={s.body}>{body}</span>
      </div>
      {inline && (
        <div className={s.reading} data-out={out}>
          <span className={s.readingValue}>
            {Number.isFinite(m.value) ? m.value.toFixed(1) : '—'}
            <small>{m.unit}</small>
          </span>
          <span className={s.readingCap}>Nominal {nominal}</span>
        </div>
      )}
      {!inline && <Steps n={n} now={now} labels={false} />}
      {actions && <span className={s.actions}>{actions}</span>}
      <button className={s.close} onClick={close} aria-label="Dismiss">
        <Icon name="close" size={14} />
      </button>
      {inline && <Steps n={n} now={now} labels />}
    </div>
  )
}
