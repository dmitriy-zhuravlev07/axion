import { useEffect, useRef, useState } from 'react'
import gsap from 'gsap'
import { FLEET, FLEET_BY_ID } from '../data/fleet'
import { STATIONS } from '../data/stations'
import { passesAround, type Pass, type SatState } from '../sim/model'
import { useSimNow } from '../sim/clock'
import { useSim } from '../sim/store'
import { STATION_CODE, durText, hhmm, inText } from '../lib/format'
import { StatusDot } from '../components/Status'
import { showCraft } from '../lib/phoneCard'
import ui from './Screen.module.css'
import s from './Coverage.module.css'

const BEFORE = 2 * 3600e3
const AFTER = 10 * 3600e3
const SPAN = BEFORE + AFTER

type FleetPass = Pass & { satId: string }

/** Who talks to the ground, when and where: every pass of the fleet over twelve hours, and each station's load. */
export function Coverage({ states }: { states: Record<string, SatState> }) {
  const selectedId = useSim((st) => st.selectedId)
  const select = useSim((st) => st.select)
  const t = useSimNow(2)
  const root = useRef<HTMLElement>(null)
  const [hoverKey, setHoverKey] = useState<string | null>(null)

  const from = t - BEFORE
  const to = t + AFTER
  const at = (ms: number) => ((Math.max(from, Math.min(to, ms)) - from) / SPAN) * 100

  const byCraft = FLEET.map((d) => ({
    def: d,
    passes: passesAround(d.id, t)
      .filter((p) => p.los > from && p.aos < to)
      .map((p) => ({ ...p, satId: d.id })),
  }))
  const all = byCraft.flatMap((r) => r.passes)
  const ahead = all.filter((p) => p.los > t)

  const stations = STATIONS.map((st) => {
    const mine = all.filter((p) => p.station === st.name)
    const live = mine.filter((p) => p.aos <= t && p.los > t)
    const next = mine.filter((p) => p.aos > t).sort((a, b) => a.aos - b.aos)[0]
    // share of the coming hours with at least one craft overhead
    const cuts = mine
      .filter((p) => p.los > t)
      .map((p) => [Math.max(t, p.aos), Math.min(to, p.los)] as const)
      .sort((a, b) => a[0] - b[0])
    let busy = 0
    let end = t
    for (const [a, b] of cuts) {
      if (b <= end) continue
      busy += b - Math.max(a, end)
      end = b
    }
    return { st, live, next, count: mine.filter((p) => p.los > t).length, load: busy / AFTER }
  })
  const hover = all.find((p) => p.satId + p.aos === hoverKey) ?? null
  const setHover = (p: FleetPass | null) => setHoverKey(p ? p.satId + p.aos : null)
  const busiest = [...stations].sort((a, b) => b.count - a.count)[0]
  const contactMs = ahead.reduce((a, p) => a + (Math.min(to, p.los) - Math.max(t, p.aos)), 0)

  // bars grow from their start, row by row
  useEffect(() => {
    const bars = root.current?.querySelectorAll('[data-bar]')
    // fromTo with an explicit end: a second run in StrictMode must not start from the first run's zero
    if (bars?.length)
      gsap.fromTo(
        bars,
        { scaleX: 0, transformOrigin: '0 50%' },
        { scaleX: 1, duration: 0.7, ease: 'power3.out', stagger: 0.012, delay: 0.15, overwrite: true, clearProps: 'transform' },
      )
  }, [])

  const grid: number[] = []
  for (let k = Math.ceil(from / 3600e3) * 3600e3; k <= to; k += 3600e3) grid.push(k)
  const hours: number[] = []
  for (let k = Math.ceil(from / 3600e3) * 3600e3; k <= to; k += 2 * 3600e3) if (Math.abs(k - t) > SPAN * 0.09) hours.push(k)

  return (
    <section ref={root} className={`panel ${ui.panel} ${ui.wide}`} data-part="coverage">
      <header className={ui.head}>
        <h2 className={ui.title}>Coverage</h2>
        <span className={ui.sub}>
          {STATIONS.length} ground stations · next 10 h
        </span>
        <span className={ui.spacer} />
        {hover ? (
          <span className={s.hoverInfo}>
            <span>{FLEET_BY_ID[hover.satId].name}</span>
            <span className={ui.sub}>{hover.station}</span>
            <span className="mono">
              {hhmm(hover.aos)}–{hhmm(hover.los)}
            </span>
            <span className={ui.sub}>
              {durText(hover.los - hover.aos)} · max {Math.round(hover.maxElDeg)}°
            </span>
          </span>
        ) : (
          <span className={`${ui.sub} ${s.hint}`}>Click a pass to select its spacecraft</span>
        )}
      </header>

      <div className={ui.kpis}>
        <div className={ui.kpi}>
          <span className={ui.kpiLabel}>Passes ahead</span>
          <span className={`mono ${ui.kpiValue}`}>{ahead.length}</span>
        </div>
        <div className={ui.kpi}>
          <span className={ui.kpiLabel}>Contact time</span>
          <span className={`mono ${ui.kpiValue}`}>
            {(contactMs / 3600e3).toFixed(1)}
            <span className={ui.kpiUnit}>h</span>
          </span>
        </div>
        <div className={ui.kpi}>
          <span className={ui.kpiLabel}>Busiest station</span>
          <span className={ui.kpiValue}>
            {busiest.st.name}
            <span className={`${ui.kpiUnit} ${s.under}`}>{busiest.count} passes</span>
          </span>
        </div>
        <div className={ui.kpi}>
          <span className={ui.kpiLabel}>Links now</span>
          <span className={`mono ${ui.kpiValue}`}>
            {stations.reduce((a, x) => a + x.live.length, 0)}
            <span className={ui.kpiUnit}>of {FLEET.length}</span>
          </span>
        </div>
      </div>

      {/* What the marks mean, said once */}
      <div className={s.legend}>
        <span>
          <i className={s.keyRamp} />
          Pass · brighter is higher above the station
        </span>
        <span>
          <i className={s.keyLive} />
          In contact now
        </span>
        <span>
          <i className={s.keyPast} />
          Past
        </span>
        <span>
          <i className={s.keyNow} />
          Now
        </span>
        <span>
          <span className={s.code}>KIR</span>
          Station of the next pass
        </span>
      </div>

      {/* Schedule: one lane per spacecraft, a bar per pass labelled with its station */}
      <div className={s.schedule} onPointerLeave={() => setHover(null)}>
        <div className={s.lane}>
          <span />
          <div className={`mono ${s.hours}`}>
            {hours.map((k) => (
              <span key={k} style={{ left: `${at(k)}%` }}>
                {hhmm(k)}
              </span>
            ))}
            <span className={s.nowLabel} style={{ left: `${at(t)}%` }}>
              Now
            </span>
          </div>
          <span className={s.nextHead}>Next</span>
        </div>
        <div className={s.lanes}>
          <div className={s.overlay}>
            {grid.map((k) => (
              <span key={k} className={s.gridLine} style={{ left: `${at(k)}%` }} />
            ))}
            <span className={s.past} style={{ width: `${at(t)}%` }} />
            <span className={s.now} style={{ left: `${at(t)}%` }} />
          </div>
          {byCraft.map(({ def, passes }) => {
            const next = passes.find((p) => p.los > t)
            return (
            <div key={def.id} className={`${s.lane} ${s.row} ${def.id === selectedId ? s.selected : ''}`}>
              <button className={s.craft} onClick={() => showCraft(def.id)}>
                <StatusDot status={states[def.id]?.status ?? 'nominal'} />
                {def.name}
              </button>
              <div className={s.track}>
                {passes.map((p) => {
                  const live = p.aos <= t && p.los > t
                  // brighter for a higher pass: more link margin, longer contact
                  const q = Math.min(1, p.maxElDeg / 60)
                  return (
                    <button
                      key={p.station + p.aos}
                      data-bar
                      className={`${s.bar} ${p.los <= t ? s.barPast : ''} ${live ? s.barLive : ''} ${hover === p ? s.barHover : ''}`}
                      style={{ left: `${at(p.aos)}%`, width: `${at(p.los) - at(p.aos)}%`, ['--q' as string]: (0.28 + 0.6 * q).toFixed(2) }}
                      onPointerEnter={() => setHover(p)}
                      onClick={() => select(p.satId)}
                      aria-label={`${def.name} over ${p.station}, ${hhmm(p.aos)} to ${hhmm(p.los)}`}
                    />
                  )
                })}
              </div>
              <span className={s.next}>
                {!next ? (
                  <span className={ui.muted}>—</span>
                ) : next.aos <= t ? (
                  <>
                    <span className={ui.live}>Live</span>
                    <span className={s.code}>{STATION_CODE[next.station]}</span>
                  </>
                ) : (
                  <>
                    <span className="mono">{hhmm(next.aos)}</span>
                    <span className={s.code}>{STATION_CODE[next.station]}</span>
                  </>
                )}
              </span>
            </div>
            )
          })}
        </div>
      </div>

      {/* Stations: who is overhead now, who is next, how busy the coming hours are */}
      <div className={s.stations}>
        <div className={`${s.stRow} ${s.stHead}`}>
          <span>Station</span>
          <span>Now</span>
          <span>Next</span>
          <span className={s.end}>Passes</span>
          <span>Load</span>
        </div>
        {stations.map(({ st, live, next, count, load }) => (
          <div key={st.id} className={s.stRow}>
            <span className={s.stName}>
              <span className={s.code}>{STATION_CODE[st.name]}</span>
              {st.name}
              <span className={`mono ${s.coords}`}>
                {Math.abs(st.latDeg).toFixed(1)}°{st.latDeg >= 0 ? 'N' : 'S'} {Math.abs(st.lonDeg).toFixed(1)}°{st.lonDeg >= 0 ? 'E' : 'W'}
              </span>
            </span>
            <span className={s.nowCell}>
              {live.length ? (
                <>
                  <span className={ui.live}>Live</span>
                  {live.map((p) => FLEET_BY_ID[p.satId].name).join(', ')}
                </>
              ) : (
                <span className={ui.muted}>Idle</span>
              )}
            </span>
            <span className={s.nextCell}>
              {next ? (
                <>
                  {FLEET_BY_ID[next.satId].name}
                  <span className="mono">{hhmm(next.aos)}</span>
                  <span className={ui.sub}>{inText(next.aos - t)}</span>
                </>
              ) : (
                <span className={ui.muted}>—</span>
              )}
            </span>
            <span className={`mono ${s.end}`}>{count}</span>
            <span className={s.load}>
              <span className={s.loadTrack}>
                <span className={s.loadFill} style={{ width: `${Math.min(100, load * 100)}%` }} />
              </span>
              <span className="mono">{Math.round(load * 100)}%</span>
            </span>
          </div>
        ))}
      </div>
    </section>
  )
}
