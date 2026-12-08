import { useEffect, useMemo, useRef, useState } from 'react'
import gsap from 'gsap'
import { CLASS_LABEL, FLEET_BY_ID, MODE_LABEL } from '../data/fleet'
import { nextContact, passes as passesIn, passesAround, stateAt } from '../sim/model'
import { useSimNow } from '../sim/clock'
import { act } from '../sim/actions'
import { useSim } from '../sim/store'
import {
  CMD_BY_KEY,
  GROUPS,
  STATE_LABEL,
  STATE_STEPS,
  commandsFor,
  pastTraffic,
  stateOf,
  timesOf,
  useCommands,
  type Command,
  type CommandDef,
} from '../sim/commands'
import { durText, hhmm, hhmmss, inText } from '../lib/format'
import { Icon } from '../components/Icon'
import { SkipButton } from '../components/SkipButton'
import { StatusPill } from '../components/Status'
import ui from './Screen.module.css'
import { IncidentBar } from '../components/IncidentBar'
import type { Incident } from '../sim/incident'
import { useScrollFade } from '../lib/scrollFade'
import { usePhone } from '../lib/media'
import s from './Control.module.css'

const HOLD_S = 1.1

/** Primary key that fires only after being held: for commands that are hard to undo. */
function HoldButton({ label, onDone, disabled }: { label: string; onDone: () => void; disabled?: boolean }) {
  const fill = useRef<HTMLSpanElement>(null)
  const tw = useRef<gsap.core.Tween | null>(null)
  // the hold completes with the latest action, not the one from when it started
  const done = useRef(onDone)
  done.current = onDone
  // a hold in progress is dropped when the button is disabled (the pass ended) or leaves the screen
  useEffect(() => {
    if (!disabled) return
    if (tw.current && tw.current.progress() < 1) {
      tw.current.kill()
      gsap.set(fill.current, { scaleX: 0 })
    }
  }, [disabled])
  useEffect(() => () => void tw.current?.kill(), [])
  const start = () => {
    if (disabled) return
    tw.current?.kill()
    tw.current = gsap.fromTo(
      fill.current,
      { scaleX: 0, opacity: 1 },
      {
        scaleX: 1,
        duration: HOLD_S,
        ease: 'none',
        onComplete: () => {
          done.current()
          gsap.to(fill.current, { opacity: 0, duration: 0.4, delay: 0.1 })
        },
      },
    )
  }
  const stop = () => {
    if (tw.current && tw.current.progress() < 1) {
      tw.current.kill()
      gsap.to(fill.current, { scaleX: 0, duration: 0.25, ease: 'power2.out' })
    }
  }
  return (
    <button
      className={`${s.primary} ${s.hold}`}
      disabled={disabled}
      onPointerDown={start}
      onPointerUp={stop}
      onPointerLeave={stop}
      onKeyDown={(e) => (e.key === ' ' || e.key === 'Enter') && !e.repeat && start()}
      onKeyUp={(e) => (e.key === ' ' || e.key === 'Enter') && stop()}
    >
      <span ref={fill} className={s.holdFill} />
      <span className={s.holdLabel}>{label}</span>
    </button>
  )
}

/** Four steps from the queue to the craft; the one in progress is lit. */
function Steps({ state }: { state: ReturnType<typeof stateOf> }) {
  const ix = STATE_STEPS.indexOf(state)
  const busy = state === 'uplinking' || state === 'acknowledged'
  return (
    <span className={s.steps} aria-label={STATE_LABEL[state]}>
      {STATE_STEPS.map((st, i) => (
        <span key={st} className={i < ix || state === 'executed' ? s.stepDone : i === ix ? (busy ? s.stepBusy : s.stepNow) : s.step} />
      ))}
    </span>
  )
}

function stepText(c: Command, t: number) {
  const x = timesOf(c)
  if (!x) return 'No pass in the next 7 h'
  const st = stateOf(c, t)
  if (st === 'queued') return `Uplink ${hhmmss(x.uplink)} · ${inText(x.uplink - t)}`
  if (st === 'uplinking') return `Uplinking via ${c.station}`
  if (st === 'acknowledged') return `On board · done in ${Math.max(1, Math.ceil((x.done - t) / 1000))} s`
  return `Executed ${hhmmss(x.done)}`
}

const LINGER_SIM_MS = 5 * 60e3
const LINGER_REAL_MS = 12e3

/** Commanding one spacecraft: pick a command, it rides the next pass; every step is visible. */
export function Control({ incident, onDismiss }: { incident: Incident | null; onDismiss: (key: string) => void }) {
  const id = useSim((st) => st.selectedId)
  const def = FLEET_BY_ID[id]
  const t = useSimNow(4)
  const list = useCommands((st) => st.list)
  const queue = useCommands((st) => st.queue)
  const cancel = useCommands((st) => st.cancel)
  const picked = useSim((st) => st.picked)
  const setPicked = useSim((st) => st.pick)
  const root = useRef<HTMLElement>(null)
  const catalogRef = useRef<HTMLDivElement>(null)
  const histRef = useRef<HTMLDivElement>(null)
  useScrollFade(catalogRef)
  useScrollFade(histRef)

  const catalog = commandsFor(def.cls)
  const state = stateAt(id, t)!
  const next = nextContact(id, t)
  const passes = passesAround(id, t)
    .filter((p) => p.los > t)
    .slice(0, 3)

  const history10 = Math.floor(t / 600e3)
  const past = useMemo(() => pastTraffic(id, t), [id, history10]) // eslint-disable-line react-hooks/exhaustive-deps
  const recent = useMemo(() => passesIn(id, t - 24 * 3600e3, t + 600e3), [id, history10]) // eslint-disable-line react-hooks/exhaustive-deps
  const mine = list.filter((c) => c.satId === id)
  // A command that has just run stays in the queue for a while with a way to its result:
  // five simulated minutes, and never less than a few real seconds, so even at 1000× it is seen.
  const seenDone = useRef(new Map<string, number>())
  const [cleared, setCleared] = useState<string[]>([])
  const real = performance.now()
  const lingering = (c: Command) => {
    if (stateOf(c, t) !== 'executed') {
      seenDone.current.delete(c.uid)
      return false
    }
    if (!seenDone.current.has(c.uid)) seenDone.current.set(c.uid, real)
    const since = t - timesOf(c)!.done
    return !cleared.includes(c.uid) && since < 30 * 60e3 && (since < LINGER_SIM_MS || real - seenDone.current.get(c.uid)! < LINGER_REAL_MS)
  }
  const pending = mine.filter((c) => stateOf(c, t) !== 'executed' || lingering(c))
  // the moment a command completes, its row lights up once
  const executedNow = pending.filter((c) => stateOf(c, t) === 'executed').map((c) => c.uid).join()
  const flashed = useRef(new Set<string>())
  useEffect(() => {
    for (const uid of executedNow.split(',').filter(Boolean)) {
      if (flashed.current.has(uid)) continue
      flashed.current.add(uid)
      const el = root.current?.querySelector(`[data-uid="${uid}"]`)
      if (el)
        gsap.fromTo(el, { backgroundColor: 'rgba(221, 245, 232, 0.12)' }, { backgroundColor: 'rgba(221, 245, 232, 0)', duration: 1.8, ease: 'power2.out', clearProps: 'backgroundColor' })
    }
  }, [executedNow])
  const done = [...past, ...mine]
    .filter((c) => stateOf(c, t) === 'executed' && !pending.includes(c))
    .sort((a, b) => timesOf(b)!.done - timesOf(a)!.done)

  // consecutive commands over one station belong to one pass
  const groups: { key: string; station: string; span: string; items: Command[] }[] = []
  for (const c of done) {
    const g = groups[groups.length - 1]
    const up = c.uplinkAt!
    if (g && g.station === c.station && Math.abs(timesOf(g.items[g.items.length - 1])!.done - up) < 20 * 60e3) g.items.push(c)
    else {
      const p = recent.find((x) => x.station === c.station && up >= x.aos - 5e3 && up <= x.los + 60e3)
      groups.push({ key: c.uid, station: c.station ?? 'Unknown', span: p ? `${hhmm(p.aos)}–${hhmm(p.los)}` : hhmm(up), items: [c] })
    }
  }
  const cmd = picked ? CMD_BY_KEY[picked] : null

  const send = (cmd: CommandDef) => {
    const c = queue(id, cmd.key)
    requestAnimationFrame(() => {
      const el = root.current?.querySelector(`[data-uid="${c.uid}"]`)
      if (el) gsap.fromTo(el, { opacity: 0, x: -12 }, { opacity: 1, x: 0, duration: 0.5, ease: 'power3.out' })
    })
  }
  // phones: the uplink line already says where and when, so the key says only what it does
  const phone = usePhone()
  const actionLabel = (cmd: CommandDef) => {
    if (!next) return 'No pass in 7 h'
    if (phone) return cmd.hazardous ? (next.active ? 'Hold to send' : 'Hold to queue') : next.active ? 'Send now' : 'Queue'
    const what = next.active ? 'send now' : `queue for the ${hhmm(next.aos)} pass`
    return cmd.hazardous ? `Hold to ${what}` : what[0].toUpperCase() + what.slice(1)
  }

  return (
    <section ref={root} className={`panel ${ui.panel} ${ui.single}`} data-part="control">
      <header className={ui.head}>
        <h2 className={ui.title}>{def.name}</h2>
        <span className={ui.sub}>
          {CLASS_LABEL[def.cls]} · {MODE_LABEL[def.mode]} mode
        </span>
        <StatusPill status={state.status} />
        <span className={ui.spacer} />
        {next?.active ? (
          <span className={s.linkState}>
            <span className={s.liveDot} />
            <span className={ui.live}>In contact</span>
            <span className={ui.sub}>
              {next.station} · until {hhmm(next.los)}
            </span>
          </span>
        ) : next ? (
          <span className={s.linkState}>
            <span className={ui.sub}>Out of contact · next pass {inText(next.aos - t)}</span>
          </span>
        ) : (
          <span className={ui.sub}>No pass in the next 7 h</span>
        )}
      </header>
      {incident?.satId === id && <IncidentBar incident={incident} variant="inline" onDismiss={onDismiss} />}

      <div className={s.body}>
        <div className={s.left}>
          <div ref={catalogRef} className={`${s.catalog} fade-scroll`}>
            {GROUPS.map((g) => {
              const items = catalog.filter((c) => c.group === g)
              if (!items.length) return null
              return (
                <section key={g} className={s.group}>
                  <h3 className="micro">{g}</h3>
                  <ul>
                    {items.map((c) => (
                      <li key={c.key}>
                        <button className={s.cmd} aria-pressed={picked === c.key} onClick={() => setPicked(picked === c.key ? null : c.key)}>
                          <span>{c.name}</span>
                          {c.hazardous && <span className={s.hazard}>Confirm</span>}
                          <span className={`mono ${s.exec}`}>{c.execS} s</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                </section>
              )
            })}
          </div>

          {/* The picked command and where it will go: always in the same place, under the list */}
          <div className={s.composer} data-composer data-empty={!cmd || undefined}>
            {cmd ? (
              <>
                <div className={s.compHead}>
                  <span className={s.compName}>{cmd.name}</span>
                  <span className={`mono ${s.exec}`}>{cmd.execS} s on board</span>
                </div>
                <p className={s.compDesc}>{cmd.desc}</p>
                <div className={s.target}>
                  <span className={ui.sub}>Uplink</span>
                  {!next ? (
                    <span className={ui.muted}>No pass in the next 7 h</span>
                  ) : next.active ? (
                    <span>
                      <span className={ui.live}>Now</span> · {next.station}
                    </span>
                  ) : (
                    <span>
                      {next.station} · <span className="mono">{hhmm(next.aos)}</span> <span className={ui.sub}>{inText(next.aos - t)}</span>
                    </span>
                  )}
                </div>
                {cmd.hazardous ? (
                  <HoldButton label={actionLabel(cmd)} disabled={!next} onDone={() => send(cmd)} />
                ) : (
                  <button className={s.primary} disabled={!next} onClick={() => send(cmd)}>
                    {actionLabel(cmd)}
                  </button>
                )}
              </>
            ) : (
              <p className={s.compHint}>Pick a command above. It goes up with the next pass, and you can follow every step on the right.</p>
            )}
          </div>
        </div>

        <div className={s.plan}>
          <section className={s.block}>
            <h3 className="micro">Passes</h3>
            <div className={s.passes}>
              {passes.map((p) => {
                const active = p.aos <= t
                const n = mine.filter((c) => c.uplinkAt != null && c.uplinkAt >= p.aos - 5e3 && c.uplinkAt <= p.los && stateOf(c, t) !== 'executed').length
                return (
                  <div key={p.station + p.aos} className={`${s.passCard} ${active ? s.passLive : ''}`}>
                    <div className={s.passTop}>
                      <span>{p.station}</span>
                      {active ? <span className={ui.live}>Live</span> : <span className={s.passIn}>{inText(p.aos - t)}</span>}
                    </div>
                    <span className={`mono ${s.passTime}`}>
                      {hhmm(p.aos)}
                      <span className={s.dash}>–</span>
                      {hhmm(p.los)}
                    </span>
                    <div className={s.passMeta}>
                      <span>
                        {durText(p.los - p.aos)} · max {Math.round(p.maxElDeg)}°
                      </span>
                      {n > 0 && <span className={s.passQueued}>{n} queued</span>}
                    </div>
                  </div>
                )
              })}
              {!passes.length && <span className={ui.sub}>No passes in the next 7 h</span>}
            </div>
          </section>

          <section className={s.block}>
            <h3 className="micro">Queue</h3>
            {!pending.length && <p className={s.empty}>Nothing queued</p>}
            <ul className={s.log}>
              {pending.map((c) => {
                const st = stateOf(c, t)
                const def = CMD_BY_KEY[c.key]
                return (
                  <li key={c.uid} data-uid={c.uid} data-state={st} className={`${s.queueRow} ${st === 'executed' ? s.queueDone : ''}`}>
                    <Steps state={st} />
                    <span className={s.logName}>{def.name}</span>
                    <span className={`${s.logState} ${st !== 'queued' ? ui.live : ''}`}>
                      {st === 'executed' && <Icon name="check" size={12} />}
                      {stepText(c, t)}
                    </span>
                    {st === 'executed' ? (
                      <span className={s.rowActions}>
                        <button className={s.result} onClick={() => act.showResult(c.satId, def.result)} title={`Open ${def.result.label.toLowerCase()} for ${def.name}`}>
                          {def.result.go === 'telemetry' && <Icon name="chart" size={12} />}
                          {def.result.label}
                        </button>
                        <button className={s.cancel} onClick={() => setCleared((x) => [...x, c.uid])} aria-label="Move to history" title="Move to history">
                          <Icon name="close" size={13} />
                        </button>
                      </span>
                    ) : st === 'queued' && c.uplinkAt != null ? (
                      <span className={s.rowActions}>
                        <SkipButton at={c.uplinkAt} now={t} className={s.skip} />
                        <button className={s.cancel} onClick={() => cancel(c.uid)} aria-label="Cancel command" title="Cancel">
                          <Icon name="close" size={13} />
                        </button>
                      </span>
                    ) : (
                      <span className={s.cancel} />
                    )}
                  </li>
                )
              })}
            </ul>
          </section>

          {/* History reads like a log: grouped by the pass that carried it, newest first */}
          <section className={`${s.block} ${s.historyBlock}`}>
            <h3 className="micro">History</h3>
            <div className={s.history} role="table" aria-label="Command history">
              <div className={`${s.histRow} ${s.histHeadRow}`} role="row">
                <span role="columnheader">Executed</span>
                <span role="columnheader">Command</span>
                <span role="columnheader">Station</span>
                <span role="columnheader">Pass</span>
                <span role="columnheader" className={s.end}>
                  On board
                </span>
              </div>
              <div ref={histRef} className={`${s.histBody} fade-scroll`} role="rowgroup">
                {groups.flatMap((g) =>
                  g.items.map((c, i) => (
                    <div key={c.uid} data-uid={c.uid} role="row" className={`${s.histRow} ${i === 0 ? s.histFirst : ''}`}>
                      <span role="cell" className={`mono ${s.histTime}`}>{hhmmss(timesOf(c)!.done)}</span>
                      <span role="cell" className={s.histName}>{CMD_BY_KEY[c.key].name}</span>
                      <span role="cell">{i === 0 ? g.station : ''}</span>
                      <span role="cell" className="mono">{i === 0 ? g.span : ''}</span>
                      <span role="cell" className={`mono ${s.end}`}>{CMD_BY_KEY[c.key].execS} s</span>
                    </div>
                  )),
                )}
              </div>
            </div>
          </section>
        </div>
      </div>
    </section>
  )
}
