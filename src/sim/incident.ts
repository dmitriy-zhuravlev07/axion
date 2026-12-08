import { useRef } from 'react'
import { FLEET, FLEET_BY_ID } from '../data/fleet'
import { CMD_BY_KEY, stateOf, timesOf, useCommands, type Command, type CommandDef } from './commands'
import { useSimNow } from './clock'
import { stateAt, THERMAL_RANGE, type SatState } from './model'

export type AlertKind = 'thermal' | 'power' | 'link'

export interface Alert {
  id: string
  satId: string
  kind: AlertKind
}

/** The command that answers each kind of deviation. */
const FIX: Record<AlertKind, string> = { thermal: 'radiator-b', power: 'safe-mode', link: 'backup-tx' }

/** What each kind watches, where nominal starts, and which side of it is good. */
const METRIC: Record<AlertKind, { label: string; unit: string; limit: number; good: 'below' | 'above'; read: (s: SatState) => number }> = {
  thermal: { label: 'Temperature', unit: '°C', limit: THERMAL_RANGE.high, good: 'below', read: (s) => s.tempC },
  power: { label: 'Battery', unit: '%', limit: 20, good: 'above', read: (s) => s.battery },
  link: { label: 'Link', unit: '%', limit: 50, good: 'above', read: (s) => s.signal },
}

/** The most pressing deviation in the fleet. */
export function findAlert(states: Record<string, SatState>): Alert | null {
  for (const d of FLEET) {
    const st = states[d.id]
    if (!st || st.status !== 'attention') continue
    // only deviations with a fix in the catalogue become incidents (a cold craft has none)
    const kind: AlertKind | null = st.tempC > THERMAL_RANGE.high ? 'thermal' : st.battery < 20 ? 'power' : st.signal < 50 ? 'link' : null
    if (!kind) continue
    return { id: `${d.id}-${kind}`, satId: d.id, kind }
  }
  return null
}

export type Phase = 'detected' | 'queued' | 'uplink' | 'onboard' | 'recovering' | 'resolved'
export const PHASES: Phase[] = ['detected', 'queued', 'uplink', 'onboard', 'recovering', 'resolved']
export const PHASE_LABEL: Record<Phase, string> = {
  detected: 'Detected',
  queued: 'Fix queued',
  uplink: 'Uplink',
  onboard: 'On board',
  recovering: 'Recovering',
  resolved: 'Nominal',
}

export interface Incident {
  key: string
  satId: string
  name: string
  kind: AlertKind
  phase: Phase
  /** 0…1 through the current phase, where the model can tell */
  progress: number
  cmd: CommandDef
  fix?: Command
  times?: { uplink: number; ack: number; done: number }
  metric: { label: string; unit: string; limit: number; value: number; start?: number }
  /** When the model says the value is back inside nominal, once a fix is planned */
  eta?: number
  /** When each step happened or is due; later than now means planned */
  at: Partial<Record<Phase, number>>
}

/**
 * When the deviation began: walk back from now until the value was inside nominal. Cached per
 * alert while it is followed without a break; after a gap (a jump in time, or the same kind of
 * alert coming back later) the walk runs again, so a new episode gets its own onset.
 */
const onsetCache = new Map<string, { onset: number; seen: number }>()
function onsetOf(a: Alert, t: number) {
  const hit = onsetCache.get(a.id)
  if (hit && hit.onset <= t && Math.abs(t - hit.seen) <= 10 * 60e3) {
    hit.seen = t
    return hit.onset
  }
  const m = METRIC[a.kind]
  let ms = t
  for (let i = 0; i < 12 * 60; i++) {
    const v = m.read(stateAt(a.satId, ms - 60e3)!)
    if (m.good === 'below' ? v <= m.limit : v >= m.limit) break
    ms -= 60e3
  }
  onsetCache.set(a.id, { onset: ms, seen: t })
  return ms
}

/**
 * When a fix brings the value back. The model is a function of time and the planned
 * commands, so this is a forward search over the same model the charts draw. Cached per fix.
 */
const recoveryCache = new Map<string, { eta: number | null; start: number }>()
function recoveryOf(fix: Command, kind: AlertKind, done: number) {
  const key = `${fix.uid}:${done}`
  const hit = recoveryCache.get(key)
  if (hit) return hit
  const m = METRIC[kind]
  const margin = m.good === 'below' ? -0.4 : 0.4
  const start = m.read(stateAt(fix.satId, done)!)
  let eta: number | null = null
  for (let ms = done; ms < done + 3 * 3600e3; ms += 20e3) {
    const v = m.read(stateAt(fix.satId, ms)!)
    if (m.good === 'below' ? v <= m.limit + margin : v >= m.limit + margin) {
      eta = ms
      break
    }
  }
  const r = { eta, start }
  recoveryCache.set(key, r)
  return r
}

/**
 * One incident from detection to recovery. Every phase comes from simulated time and the
 * command plan, so scrubbing the clock replays it; recovery ends when the model says so,
 * not when the noisy reading first dips, so it never flickers at the threshold.
 */
export function useIncident(alert: Alert | null, states: Record<string, SatState>): Incident | null {
  const t = useSimNow(4)
  const list = useCommands((st) => st.list)
  const last = useRef<Alert | null>(null)
  if (alert) last.current = alert
  const a = alert ?? last.current
  if (!a) return null

  const cmd = CMD_BY_KEY[FIX[a.kind]]
  const fix = list.filter((c) => c.satId === a.satId && c.key === cmd.key).at(-1)
  const times = fix ? timesOf(fix) : null
  const step = fix ? stateOf(fix, t) : null
  // a fix that has not run yet only counts while the deviation is still there
  if (!alert && step !== 'executed') return null

  const m = METRIC[a.kind]
  const st = states[a.satId]
  const value = st ? m.read(st) : NaN
  const rec = fix && times ? recoveryOf(fix, a.kind, times.done) : null
  const eta = rec?.eta ?? undefined

  const at: Incident['at'] = { detected: onsetOf(a, t) }
  if (fix && times) Object.assign(at, { queued: fix.queuedAt, uplink: times.uplink, onboard: times.ack, recovering: times.done, resolved: eta })

  let phase: Phase = 'detected'
  let progress = 0
  if (fix && times) {
    if (step === 'queued') phase = 'queued'
    else if (step === 'uplinking') {
      phase = 'uplink'
      progress = (t - times.uplink) / (times.ack - times.uplink)
    } else if (step === 'acknowledged') {
      phase = 'onboard'
      progress = (t - times.ack) / (times.done - times.ack)
    } else if (eta == null) {
      // the model has no recovery in sight: fall back on the live reading
      phase = alert ? 'recovering' : 'resolved'
    } else if (t < eta) {
      phase = 'recovering'
      progress = (t - times.done) / (eta - times.done)
    } else phase = 'resolved'
  }
  return {
    key: `${a.id}:${phase === 'resolved' ? 'resolved' : 'open'}`,
    satId: a.satId,
    name: FLEET_BY_ID[a.satId].name,
    kind: a.kind,
    phase,
    progress: Math.max(0, Math.min(1, progress)),
    cmd,
    fix,
    times: times ?? undefined,
    metric: { label: m.label, unit: m.unit, limit: m.limit, value, start: rec?.start },
    eta,
    at,
  }
}
