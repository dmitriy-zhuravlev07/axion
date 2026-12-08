import { useEffect, useMemo, useRef, useState } from 'react'
import { create } from 'zustand'
import { useSimNow } from '../sim/clock'
import { CMD_BY_KEY, satName, stateOf, timesOf, useCommands } from '../sim/commands'
import { PHASE_LABEL, type Incident } from '../sim/incident'
import { act } from '../sim/actions'
import { useSim } from '../sim/store'
import { passesAround } from '../sim/model'
import { FLEET } from '../data/fleet'
import { KEYS } from '../lib/hotkeys'
import { durText, hhmm, STATION_CODE } from '../lib/format'
import { Icon } from './Icon'
import { Popover } from './Popover'
import { Empty } from './Empty'
import bar from './TopBar.module.css'
import s from './TopMenus.module.css'

// ── Notifications ─────────────────────────────────────────────────────────────

interface Note {
  id: string
  tone: 'warn' | 'ok' | 'info'
  icon: 'alert' | 'check' | 'uplink'
  title: string
  body: string
  at: number
  action?: { label: string; run: () => void }
  /** Routine: listed, but never lights the bell */
  quiet?: boolean
}

const KIND_TITLE = { thermal: 'Thermal drift', power: 'Low battery', link: 'Weak link' } as const

const openTelemetry = (id: string) => {
  useSim.getState().select(id)
  useSim.getState().setTab('telemetry')
}
const openControl = (id: string) => {
  useSim.getState().select(id)
  useSim.getState().setTab('control')
}

/**
 * What happened, newest first, read from the same model as the rest of the dashboard: the open
 * incident, its recovery, and every command sent from Control with where it stands. Like
 * everything else it follows the clock, so scrubbing back takes later entries away.
 */
function useFeed(incident: Incident | null, t: number): Note[] {
  const list = useCommands((st) => st.list)
  return useMemo(() => {
    const out: Note[] = []
    const n = incident
    if (n && n.phase !== 'resolved') {
      const m = n.metric
      out.push({
        id: n.key,
        tone: 'warn',
        icon: 'alert',
        title: `${KIND_TITLE[n.kind]} · ${n.name}`,
        body: `${Number.isFinite(m.value) ? m.value.toFixed(1) : '—'} ${m.unit}, nominal ${n.kind === 'thermal' ? 'below' : 'above'} ${m.limit} ${m.unit} · ${n.phase === 'detected' ? 'no fix sent' : PHASE_LABEL[n.phase].toLowerCase()}`,
        at: n.at.detected ?? t,
        action: n.phase === 'detected' ? { label: n.cmd.name, run: () => useSim.getState().prepare(n.satId, n.cmd.key) } : { label: 'Telemetry', run: () => openTelemetry(n.satId) },
      })
    }
    if (n && n.phase === 'resolved') {
      out.push({
        id: n.key,
        tone: 'ok',
        icon: 'check',
        title: `${n.name} is back to nominal`,
        body: `${n.metric.value.toFixed(1)} ${n.metric.unit} · ${n.cmd.name} at ${hhmm(n.times!.done)}`,
        at: n.eta ?? n.times!.done,
        action: { label: 'Telemetry', run: () => openTelemetry(n.satId) },
      })
    }
    for (const c of list) {
      if (c.queuedAt > t) continue
      const def = CMD_BY_KEY[c.key]
      const x = timesOf(c)
      const state = stateOf(c, t)
      const where = c.station ? ` via ${STATION_CODE[c.station] ?? c.station}` : ''
      if (state === 'executed')
        out.push({
          id: `${c.uid}:done`,
          tone: 'info',
          icon: 'check',
          title: `${def.name} executed`,
          body: `${satName(c.satId)}${where}`,
          at: x!.done,
          action: { label: def.result.label, run: () => act.showResult(c.satId, def.result) },
        })
      else
        out.push({
          id: `${c.uid}:sent`,
          tone: 'info',
          icon: 'uplink',
          title: state === 'queued' ? `${def.name} queued` : `${def.name} · ${state === 'uplinking' ? 'uplinking' : 'on board'}`,
          body: `${satName(c.satId)} · ${!x ? 'no pass in 7 h' : state === 'queued' ? `uplink ${hhmm(x.uplink)}${where}` : `done ${hhmm(x.done)}`}`,
          at: c.queuedAt,
          action: { label: 'Control', run: () => openControl(c.satId) },
        })
    }
    // passes that opened in the last hour: the routine traffic of the shift
    const recent = FLEET.flatMap((d) => passesAround(d.id, t).filter((p) => p.aos <= t && p.aos > t - 3600e3).map((p) => ({ d, p })))
      .sort((a, b) => b.p.aos - a.p.aos)
      .slice(0, 4)
    for (const { d, p } of recent) {
      const live = p.los > t
      out.push({
        id: `pass:${d.id}:${p.aos}`,
        quiet: true,
        tone: 'info',
        icon: 'uplink',
        title: live ? `${d.name} in contact` : `${d.name} pass complete`,
        body: `${p.station} · ${hhmm(p.aos)}–${hhmm(p.los)}, max ${Math.round(p.maxElDeg)}°`,
        at: p.aos,
        action: { label: 'Coverage', run: () => useSim.getState().setTab('coverage') },
      })
    }
    // what needs the operator stays on top; the rest is newest first
    return out.sort((a, b) => Number(b.tone === 'warn') - Number(a.tone === 'warn') || b.at - a.at)
    // t only matters where a command changes state or the incident moves, both reflected here
  }, [incident, list, t])
}

/** Which entries the operator has seen; the bell's dot shows only for new ones. */
const useSeen = create<{ ids: string[]; mark: (ids: string[]) => void }>((set) => ({
  ids: [],
  // nothing new: keep the same array, so the menu doesn't re-render on every tick
  mark: (ids) => set((st) => (ids.every((id) => st.ids.includes(id)) ? st : { ids: [...new Set([...st.ids, ...ids])] })),
}))

const ago = (ms: number) => (ms < 60e3 ? 'just now' : `${durText(ms)} ago`)

export function Notifications({ incident }: { incident: Incident | null }) {
  const btn = useRef<HTMLButtonElement>(null)
  const [open, setOpen] = useState(false)
  const t = useSimNow(1)
  const feed = useFeed(incident, t)
  const seen = useSeen((st) => st.ids)
  const fresh = feed.filter((x) => !x.quiet && !seen.includes(x.id)).length
  // what is on screen while open counts as read
  useEffect(() => {
    if (open) useSeen.getState().mark(feed.map((x) => x.id))
  }, [open, feed])

  const run = (f: () => void) => {
    setOpen(false)
    f()
  }

  return (
    <>
      <button
        ref={btn}
        className={bar.iconBtn}
        aria-label={fresh ? `Notifications, ${fresh} new` : 'Notifications'}
        aria-expanded={open}
        aria-haspopup="dialog"
        data-open={open || undefined}
        onClick={() => setOpen((o) => !o)}
      >
        <Icon name="bell" size={17} />
        {fresh > 0 && <span className={bar.badge} />}
      </button>
      <Popover open={open} onClose={() => setOpen(false)} anchor={btn} label="Notifications">
        <header className={s.head}>
          <span className={s.headTitle}>Notifications</span>
          <span className={s.headSub}>Last hour and open items</span>
        </header>
        <div className={s.feed}>
          {!feed.length && <Empty icon="check" title="You're all caught up" body="Alerts and commands you send will show up here." />}
          {feed.map((x) => (
            <article key={x.id} className={s.note} data-tone={x.tone}>
              <span className={s.noteIcon}>
                <Icon name={x.icon} size={13} />
              </span>
              <div className={s.noteText}>
                <span className={s.noteTitle}>{x.title}</span>
                <span className={s.noteBody}>{x.body}</span>
                <span className={s.noteTime}>
                  {hhmm(x.at)} · {x.at > t ? 'planned' : ago(t - x.at)}
                </span>
              </div>
              {x.action && (
                <button className={s.noteAction} onClick={() => run(x.action!.run)}>
                  {x.action.label}
                </button>
              )}
            </article>
          ))}
        </div>
      </Popover>
    </>
  )
}

// ── Operator ──────────────────────────────────────────────────────────────────

const SHORTCUTS: [string, string][] = [
  ['Search and commands', KEYS.palette],
  ['Switch screens', '1 – 5'],
  ['Globe or map', KEYS.view],
  ['Pause or play', KEYS.play],
  ['Slower · faster', `${KEYS.slower}  ${KEYS.faster}`],
  ['Back to live', KEYS.live],
  ['Time ±10 min (Shift ±1 h)', `${KEYS.back}  ${KEYS.forward}`],
  ['Previous · next craft', `${KEYS.prev}  ${KEYS.next}`],
]

/** Shifts run 06:00–18:00 and 18:00–06:00 UTC. */
function shiftStart(now: number) {
  const d = new Date(now)
  const h = d.getUTCHours()
  const start = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), h >= 18 ? 18 : 6)
  return h < 6 ? start - 12 * 3600e3 : start
}

export function Operator() {
  const btn = useRef<HTMLButtonElement>(null)
  const [open, setOpen] = useState(false)
  const [keys, setKeys] = useState(false)
  const sent = useCommands((st) => st.list.length)
  const now = Date.now()
  const since = shiftStart(now)
  const night = new Date(since).getUTCHours() === 18

  return (
    <>
      <button
        ref={btn}
        className={`${bar.avatar} ${s.avatarBtn}`}
        aria-label="Operator M. Reyes"
        aria-expanded={open}
        aria-haspopup="dialog"
        data-open={open || undefined}
        onClick={() => setOpen((o) => !o)}
      >
        MR
      </button>
      <Popover open={open} onClose={() => setOpen(false)} anchor={btn} label="Operator" width={320}>
        <header className={s.who}>
          <span className={`${bar.avatar} ${s.avatarLg}`}>MR</span>
          <span className={s.whoText}>
            <span className={s.headTitle}>M. Reyes</span>
            <span className={s.headSub}>Flight operator · {night ? 'Night' : 'Day'} shift</span>
          </span>
          <span className={s.onDuty}>
            <span className={s.onDutyDot} />
            On duty
          </span>
        </header>
        <dl className={s.facts}>
          <div>
            <dt>Shift</dt>
            <dd className="mono">
              {hhmm(since)}–{hhmm(since + 12 * 3600e3)} UTC
            </dd>
          </div>
          <div>
            <dt>On shift for</dt>
            <dd className="mono">{durText(now - since)}</dd>
          </div>
          <div>
            <dt>Commands sent</dt>
            <dd className="mono">{sent}</dd>
          </div>
          <div>
            <dt>Authority</dt>
            <dd>All 11 spacecraft</dd>
          </div>
        </dl>
        <button className={s.disclose} aria-expanded={keys} onClick={() => setKeys((k) => !k)}>
          Keyboard shortcuts
          <span className={s.chev} data-open={keys || undefined}>
            <Icon name="down" size={13} />
          </span>
        </button>
        {keys && (
          <dl className={s.keys}>
            {SHORTCUTS.map(([what, k]) => (
              <div key={what}>
                <dt>{what}</dt>
                <dd>
                  <kbd className={bar.kbd}>{k}</kbd>
                </dd>
              </div>
            ))}
          </dl>
        )}
        <button
          className={s.signOut}
          onClick={() => {
            setOpen(false)
            useSim.getState().setSignedOut(true)
          }}
        >
          <Icon name="logout" size={15} />
          Sign out
        </button>
      </Popover>
    </>
  )
}
