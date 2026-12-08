import { useEffect, useId, useMemo, useRef, useState } from 'react'
import gsap from 'gsap'
import { CLASS_LABEL, FLEET_BY_ID, MODE_LABEL } from '../data/fleet'
import { THERMAL_RANGE, periodMin, stateAt, telemetrySeries, type Series } from '../sim/model'
import { glideTo, isLive, seek, useSimNow, clock } from '../sim/clock'
import { useSim } from '../sim/store'
import { durText, hhmm } from '../lib/format'
import { CMD_BY_KEY, timesOf, useCommands } from '../sim/commands'
import { Segmented } from '../components/Segmented'
import { StatusPill } from '../components/Status'
import { usePhone } from '../lib/media'
import ui from './Screen.module.css'
import { IncidentBar } from '../components/IncidentBar'
import type { Incident } from '../sim/incident'
import s from './Telemetry.module.css'

type Win = '6h' | '12h' | '24h'
const WIN_MS: Record<Win, number> = { '6h': 6 * 3600e3, '12h': 12 * 3600e3, '24h': 24 * 3600e3 }
const TICK_H: Record<Win, number> = { '6h': 1, '12h': 2, '24h': 4 }
// most of the window is history; the rest is the model's forecast
const PAST = 0.75

interface Spans {
  eclipse: [number, number][]
  contact: [number, number][]
}

/** Runs of `true` in a flag series, as time spans. */
function runs(t: number[], flags: boolean[], step: number): [number, number][] {
  const out: [number, number][] = []
  let start = -1
  flags.forEach((f, i) => {
    if (f && start < 0) start = i
    if ((!f || i === flags.length - 1) && start >= 0) {
      out.push([t[start] - step / 2, t[f ? i : i - 1] + step / 2])
      start = -1
    }
  })
  return out
}

interface PlotProps {
  values: number[]
  series: Series
  from: number
  to: number
  now: number
  width: number
  height: number
  domain: [number, number]
  /** Nominal band: outside it the line turns amber */
  band: [number, number]
  /** Labelled reference lines */
  refs: { v: number; label: string }[]
  spans: Spans
  showContacts?: boolean
  hoverT: number | null
  /** How the value under the cursor is written */
  fmt: (v: number) => string
  /** Operator commands, at the moment they complete on board */
  events: { t: number; label: string }[]
  showEventLabels?: boolean
  /** Where the model brings the value back inside nominal */
  goal?: { t: number; v: number; label: string }
}

function Plot({ values, series, from, to, now, width: w, height: h, domain, band, refs, spans, showContacts, hoverT, fmt, events, showEventLabels, goal }: PlotProps) {
  const uid = useId().replace(/:/g, '')
  const pad = 8
  const x = (t: number) => ((t - from) / (to - from)) * w
  const y = (v: number) => pad + (1 - (v - domain[0]) / (domain[1] - domain[0])) * (h - pad * 2)
  const nowX = x(now)

  const path = (pred: (t: number) => boolean) => {
    let d = ''
    let open = false
    series.t.forEach((t, i) => {
      if (!pred(t)) {
        open = false
        return
      }
      d += `${open ? 'L' : 'M'}${x(t).toFixed(1)},${y(values[i]).toFixed(1)}`
      open = true
    })
    return d
  }
  // one sample of overlap so past and forecast meet at "now"
  const past = path((t) => t <= now + series.step)
  const future = path((t) => t >= now - series.step)
  const area = `${past}L${Math.min(nowX, x(series.t[series.t.length - 1])).toFixed(1)},${h}L${x(series.t[0]).toFixed(1)},${h}Z`

  const yHi = y(band[1])
  const yLo = y(band[0])
  const hi = hoverT == null ? null : Math.round((hoverT - series.t[0]) / series.step)
  const hv = hi != null && hi >= 0 && hi < values.length ? values[hi] : null

  return (
    <svg className={s.plot} width={w} height={h} viewBox={`0 0 ${w} ${h}`}>
      <defs>
        <linearGradient id={`fill-${uid}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#fff" stopOpacity="0.07" />
          <stop offset="1" stopColor="#fff" stopOpacity="0" />
        </linearGradient>
        <clipPath id={`in-${uid}`}>
          <rect x="0" y={yHi} width={w} height={Math.max(0, yLo - yHi)} />
        </clipPath>
        <clipPath id={`out-${uid}`}>
          <rect x="0" y="0" width={w} height={Math.max(0, yHi)} />
          <rect x="0" y={yLo} width={w} height={Math.max(0, h - yLo)} />
        </clipPath>
      </defs>

      {spans.eclipse.map(([a, b]) => (
        <rect key={a} className={s.eclipse} x={x(a)} y="0" width={Math.max(0, x(b) - x(a))} height={h} />
      ))}
      {refs.map((r) => (
        <g key={r.label} className={s.ref}>
          <line x1="0" x2={w} y1={y(r.v)} y2={y(r.v)} />
          <text x="4" y={y(r.v) - 5}>
            {r.label}
          </text>
        </g>
      ))}
      <rect className={s.future} x={nowX} y="0" width={Math.max(0, w - nowX)} height={h} />

      <path d={area} fill={`url(#fill-${uid})`} clipPath={`url(#in-${uid})`} />
      <path d={past} className={s.line} clipPath={`url(#in-${uid})`} />
      <path d={past} className={`${s.line} ${s.lineWarn}`} clipPath={`url(#out-${uid})`} />
      <path d={future} className={`${s.line} ${s.forecast}`} clipPath={`url(#in-${uid})`} />
      <path d={future} className={`${s.line} ${s.forecast} ${s.lineWarn}`} clipPath={`url(#out-${uid})`} />

      {showContacts &&
        spans.contact.map(([a, b]) => (
          <rect key={a} className={`${s.pass} ${b < now ? s.passPast : ''}`} x={x(a)} y={h - 4} width={Math.max(2, x(b) - x(a))} height="3" rx="1.5" />
        ))}

      {events.map((e) => (
        <g key={e.t + e.label} className={`${s.event} ${e.t > now ? s.eventPlanned : ''}`}>
          <line x1={x(e.t)} x2={x(e.t)} y1="0" y2={h} />
          <circle cx={x(e.t)} cy="4" r="2.5" />
          {showEventLabels && (
            <text x={x(e.t) + 7} y="12">
              {e.label}
            </text>
          )}
        </g>
      ))}
      {goal && goal.t >= from && goal.t <= to && (
        <g className={`${s.goal} ${goal.t <= now ? s.goalReached : ''}`}>
          <circle cx={x(goal.t)} cy={y(goal.v)} r="3.5" />
          <text x={x(goal.t) + (x(goal.t) > w - 140 ? -8 : 8)} y={y(goal.v) + 15} textAnchor={x(goal.t) > w - 140 ? 'end' : 'start'}>
            {goal.label}
          </text>
        </g>
      )}
      <line className={s.now} x1={nowX} x2={nowX} y1="0" y2={h} />
      {hoverT != null && hv != null && (
        <g className={s.hover}>
          <line x1={x(hoverT)} x2={x(hoverT)} y1="0" y2={h} />
          <circle cx={x(hoverT)} cy={y(hv)} r="3" className={hv > band[1] || hv < band[0] ? s.dotWarn : ''} />
          {(() => {
            // the value rides next to the dot, flipping sides near the right edge
            const label = fmt(hv)
            const tw = label.length * 6.4 + 14
            const left = x(hoverT) > w - tw - 16
            const tx = left ? x(hoverT) - tw - 8 : x(hoverT) + 8
            const ty = Math.max(2, Math.min(h - 22, y(hv) - 10))
            return (
              <g className={s.tag} transform={`translate(${tx},${ty})`}>
                <rect width={tw} height="20" rx="6" />
                <text x={tw / 2} y="13.5" textAnchor="middle">
                  {label}
                </text>
              </g>
            )
          })()}
        </g>
      )}
    </svg>
  )
}

/** One spacecraft's battery, temperature and link over hours of history and forecast. */
export function Telemetry({ incident, onDismiss }: { incident: Incident | null; onDismiss: (key: string) => void }) {
  const id = useSim((st) => st.selectedId)
  const def = FLEET_BY_ID[id]
  // panels sample time slowly; while the chart is being moved it follows at full rate
  const [fast, setFast] = useState(false)
  const t = useSimNow(fast ? 30 : 2)
  const drag = useRef<{ x: number; t: number; moved: boolean } | null>(null)
  const fastUntil = useRef(0)
  const quicken = (ms: number) => {
    fastUntil.current = Math.max(fastUntil.current, performance.now() + ms)
    setFast(true)
  }
  useEffect(() => {
    if (!fast) return
    const id = setInterval(() => performance.now() > fastUntil.current && !drag.current && setFast(false), 250)
    return () => clearInterval(id)
  }, [fast])
  const [dragging, setDragging] = useState(false)
  const list = useCommands((st) => st.list)
  const [win, setWin] = useState<Win>('6h')
  const [hoverT, setHoverT] = useState<number | null>(null)
  const charts = useRef<HTMLDivElement>(null)
  const root = useRef<HTMLElement>(null)
  const [size, setSize] = useState({ w: 600, h: 150 })
  // phones: charts stacked full width at a fixed height, readouts above them; the page scrolls
  const phone = usePhone()

  const W = WIN_MS[win]
  const from = t - W * PAST
  const to = from + W
  // recompute only when time crosses a sample; between samples the plot just slides
  const step = (periodMin(id) * 60e3) / 64
  const bucket = Math.floor(t / step)
  const series = useMemo(() => {
    const b = bucket * step
    return telemetrySeries(id, b - W * PAST - step * 2, b + W * (1 - PAST) + step * 2)
    // the command list is a dependency: a command can change what the model computes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, win, bucket, list])
  const events = list
    .filter((c) => c.satId === id && timesOf(c))
    .map((c) => ({ t: timesOf(c)!.done, label: CMD_BY_KEY[c.key].name }))
    .filter((e) => e.t >= from && e.t <= to)
  const spans = useMemo<Spans>(
    () => ({ eclipse: runs(series.t, series.sunlit.map((v) => !v), series.step), contact: runs(series.t, series.contact, series.step) }),
    [series],
  )
  const now = stateAt(id, t)!

  useEffect(() => {
    const el = charts.current!
    const ro = new ResizeObserver(() => {
      // layout size, not the on-screen one: on large screens the interface is zoomed
      const r = { width: el.clientWidth, height: el.clientHeight }
      // three rows share the height; the readout column is fixed
      if (phone) setSize({ w: Math.max(200, Math.round(r.width)), h: 112 })
      else setSize({ w: Math.max(200, r.width - 168), h: Math.max(80, (r.height - 2 * 14) / 3) })
    })
    ro.observe(el)
    return () => ro.disconnect()
  }, [phone])

  // a new craft or window draws itself in from the left
  useEffect(() => {
    const paths = root.current?.querySelectorAll('[data-draw]')
    if (paths?.length) gsap.fromTo(paths, { clipPath: 'inset(0 100% 0 0)' }, { clipPath: 'inset(0 0% 0 0)', duration: 0.9, ease: 'power3.out', stagger: 0.08, overwrite: true, clearProps: 'clipPath' })
  }, [id, win])

  const at = (vals: number[]) => {
    if (hoverT == null) return null
    const i = Math.round((hoverT - series.t[0]) / series.step)
    return i >= 0 && i < vals.length ? vals[i] : null
  }
  const inWin = (vals: number[]) => {
    const sel = vals.filter((_, i) => series.t[i] >= from && series.t[i] <= Math.min(to, t))
    return [Math.min(...sel), Math.max(...sel)]
  }
  const tempVals = series.temp
  const [tMin, tMax] = [Math.min(...tempVals), Math.max(...tempVals)]
  const { low, high } = THERMAL_RANGE

  const rows = [
    {
      key: 'battery',
      label: 'Battery',
      unit: '%',
      decimals: 0,
      values: series.battery,
      value: at(series.battery) ?? now.battery,
      state: hoverT == null ? (now.sunlit ? 'Charging' : 'In eclipse') : null,
      domain: [0, 100] as [number, number],
      band: [20, 101] as [number, number],
      refs: [{ v: 20, label: 'Low 20 %' }],
    },
    {
      key: 'temp',
      label: 'Thermal',
      unit: '°C',
      decimals: 1,
      values: tempVals,
      value: at(tempVals) ?? now.tempC,
      state: hoverT == null ? (now.tempC > high ? 'Above nominal' : now.tempC < low ? 'Below nominal' : 'Within nominal') : null,
      domain: [Math.min(low, tMin) - 6, Math.max(high, tMax) + 6] as [number, number],
      band: [low, high] as [number, number],
      refs: [
        { v: high, label: `Nominal ${high} °C` },
        { v: low, label: `${low} °C` },
      ],
    },
    {
      key: 'link',
      label: 'Link quality',
      unit: '%',
      decimals: 0,
      values: series.link,
      value: at(series.link) ?? now.signal,
      state: hoverT == null ? (now.contactStation ? `Via ${now.contactStation}` : 'Relayed') : null,
      domain: [30, 100] as [number, number],
      band: [50, 101] as [number, number],
      refs: [{ v: 50, label: 'Minimum 50 %' }],
    },
  ]

  // the incident's commands are labelled on the chart they act on, with where recovery lands
  const mine = incident?.satId === id ? incident : null
  const labelRow = mine?.kind === 'thermal' ? 'temp' : mine?.kind === 'link' ? 'link' : 'battery'
  const goal =
    mine?.kind === 'thermal' && mine.eta && mine.phase !== 'detected'
      ? { t: mine.eta, v: high, label: mine.eta <= t ? `Nominal at ${hhmm(mine.eta)}` : `Nominal by ~${hhmm(mine.eta)}` }
      : undefined

  // Hover reads values; drag moves time like sliding paper (right is earlier); a click glides there.
  const move = (e: React.PointerEvent) => {
    const d = drag.current
    if (d) {
      const dx = e.clientX - d.x
      if (!d.moved && Math.abs(dx) > 3) {
        d.moved = true
        setDragging(true)
        setHoverT(null)
      }
      if (d.moved) seek(d.t - (dx / size.w) * W)
      if (d.moved) return
    }
    const wrap = (e.target as Element).closest('[data-plot]')
    if (!wrap) return setHoverT(null)
    const r = wrap.getBoundingClientRect()
    setHoverT(from + ((e.clientX - r.left) / r.width) * W)
  }
  const down = (e: React.PointerEvent) => {
    if (e.button !== 0 || !(e.target as Element).closest('[data-plot]')) return
    // a touch has no hover before it: where the finger lands is what a tap jumps to
    if (e.pointerType !== 'mouse') move(e)
    ;(e.currentTarget as Element).setPointerCapture(e.pointerId)
    drag.current = { x: e.clientX, t: clock.t, moved: false }
    quicken(600)
  }
  const up = () => {
    const d = drag.current
    drag.current = null
    setDragging(false)
    if (d && !d.moved && hoverT != null) {
      glideTo(hoverT)
      quicken(1400)
    } else quicken(300)
  }
  // the browser took the gesture (a phone scrolling the page): no jump, nothing held
  const cancel = () => {
    drag.current = null
    setDragging(false)
    setHoverT(null)
  }

  const ticks: number[] = []
  const tickMs = TICK_H[win] * 3600e3
  // hours that would crowd the "Now" label are left out
  for (let k = Math.ceil(from / tickMs) * tickMs; k <= to; k += tickMs) if (Math.abs(k - t) > W * 0.05) ticks.push(k)

  // what the charts show and over how long: beside the title, or on phones right above the charts
  const chartTools = (
    <>
      <div className={s.legend}>
        <span>
          <i className={s.keyEclipse} />
          Eclipse
        </span>
        <span>
          <i className={s.keyPass} />
          Contact
        </span>
        <span>
          <i className={s.keyForecast} />
          Forecast
        </span>
      </div>
      <Segmented
        ariaLabel="Time window"
        value={win}
        onChange={setWin}
        options={(['6h', '12h', '24h'] as Win[]).map((v) => ({ value: v, label: v.replace('h', ' h') }))}
      />
    </>
  )

  return (
    <section ref={root} className={`panel ${ui.panel} ${ui.single}`} data-part="telemetry">
      <header className={ui.head}>
        <h2 className={ui.title}>{def.name}</h2>
        <span className={ui.sub}>
          {CLASS_LABEL[def.cls]} · {MODE_LABEL[def.mode]} mode
        </span>
        <StatusPill status={now.status} />
        <span className={ui.spacer} />
        {!phone && <div className={s.headTools}>{chartTools}</div>}
      </header>
      {incident?.satId === id && <IncidentBar incident={incident} variant="inline" onDismiss={onDismiss} />}
      {phone && <div className={s.tools}>{chartTools}</div>}

      <div
        ref={charts}
        className={`${s.charts} ${dragging ? s.dragging : ''}`}
        onPointerMove={move}
        onPointerDown={down}
        onPointerUp={up}
        onPointerCancel={cancel}
        onPointerLeave={() => !drag.current && setHoverT(null)}
      >
        {rows.map((r) => {
          const [mn, mx] = inWin(r.values)
          const out = r.value > r.band[1] || r.value < r.band[0]
          return (
            <div key={r.key} className={s.chartRow}>
              <div className={s.readout}>
                <span className="label">{r.label}</span>
                <span className={`mono ${s.value} ${out ? ui.warn : ''}`}>
                  {r.value.toFixed(r.decimals)}
                  <span className={s.unit}>{r.unit}</span>
                </span>
                <span className={`${s.state} ${out ? ui.warn : ''}`}>{r.state ?? hhmm(hoverT!)}</span>
                <span className={`mono ${s.range}`}>
                  {mn.toFixed(r.decimals)} – {mx.toFixed(r.decimals)}
                  <span className={s.rangeCaption}> past {(W * PAST) / 3600e3} h</span>
                </span>
              </div>
              <div className={s.plotWrap} data-draw data-plot>
                <Plot
                  values={r.values}
                  series={series}
                  from={from}
                  to={to}
                  now={t}
                  width={size.w}
                  height={size.h}
                  domain={r.domain}
                  band={r.band}
                  refs={r.refs}
                  spans={spans}
                  showContacts={r.key === 'link'}
                  hoverT={hoverT}
                  fmt={(v) => `${v.toFixed(r.decimals)} ${r.unit}`}
                  events={events}
                  showEventLabels={r.key === labelRow}
                  goal={r.key === 'temp' ? goal : undefined}
                />
              </div>
            </div>
          )
        })}
      </div>

      <div className={s.axis}>
        <span className={s.hint}>{dragging ? 'Release to stay here' : phone ? 'Swipe sideways to scrub · tap to jump' : 'Drag to scrub · click to jump'}</span>
        <div className={`mono ${s.ticks}`}>
          {ticks.map((k) => (
            <span key={k} style={{ left: `${((k - from) / W) * 100}%`, opacity: hoverT != null && Math.abs(k - hoverT) < W * 0.07 ? 0 : 1 }}>
              {hhmm(k)}
            </span>
          ))}
          <span
            className={`${s.nowTick} ${dragging ? s.nowTickActive : ''}`}
            style={{ left: `${PAST * 100}%`, opacity: hoverT != null && Math.abs(t - hoverT) < W * 0.07 ? 0 : 1 }}
          >
            {isLive() ? 'Now' : hhmm(t)}
          </span>
          {hoverT != null && (
            <span className={s.hoverTick} style={{ left: `${((hoverT - from) / W) * 100}%` }}>
              {hhmm(hoverT)}
              <span className={s.hoverRel}>{Math.abs(hoverT - t) < 60e3 ? 'now' : hoverT < t ? `${durText(t - hoverT)} ago` : `in ${durText(hoverT - t)}`}</span>
            </span>
          )}
        </div>
      </div>
    </section>
  )
}
