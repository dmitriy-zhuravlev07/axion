import { useMemo, useRef, useState } from 'react'
import { useScrollFade } from '../lib/scrollFade'
import { CLASS_LABEL, EMPTY_FILTER, FLEET, MODE_LABEL, STATUS_LABEL, type Status } from '../data/fleet'
import { THERMAL_RANGE, nextContact, type SatState } from '../sim/model'
import { useSimNow } from '../sim/clock'
import { useSim } from '../sim/store'
import { hhmm, inText } from '../lib/format'
import { Icon } from '../components/Icon'
import { TickScale } from '../components/Scales'
import { SignalBars, StatusDot } from '../components/Status'
import { Empty } from '../components/Empty'
import { showCraft } from '../lib/phoneCard'
import ui from './Screen.module.css'
import s from './FleetTable.module.css'

type SortKey = 'name' | 'altitude' | 'battery' | 'temp' | 'signal' | 'contact'
const STATUS_ORDER: Status[] = ['attention', 'nominal', 'standby']

const COLUMNS: { key: SortKey | null; label: string; align?: 'end' }[] = [
  { key: 'name', label: 'Spacecraft' },
  { key: null, label: 'Mode' },
  { key: 'altitude', label: 'Altitude', align: 'end' },
  { key: 'battery', label: 'Battery' },
  { key: 'temp', label: 'Thermal', align: 'end' },
  { key: 'signal', label: 'Link' },
  { key: 'contact', label: 'Contact' },
]

/** The whole fleet side by side: every figure the list hides, sortable, one row per craft. */
export function FleetTable({ states }: { states: Record<string, SatState> }) {
  const selectedId = useSim((st) => st.selectedId)
  const t = useSimNow(1)
  const body = useRef<HTMLDivElement>(null)
  useScrollFade(body)
  const [only, setOnly] = useState<Status | null>(null)
  const [sort, setSort] = useState<{ key: SortKey; dir: 1 | -1 }>({ key: 'name', dir: 1 })

  const contacts = useMemo(() => Object.fromEntries(FLEET.map((d) => [d.id, nextContact(d.id, t)])), [t])
  const statusOf = (id: string) => states[id]?.status ?? 'nominal'

  const rows = useMemo(() => {
    const value = (id: string): number | string => {
      const st = states[id]
      const c = contacts[id]
      switch (sort.key) {
        case 'name':
          return FLEET.findIndex((d) => d.id === id)
        case 'altitude':
          return st.altitudeKm
        case 'battery':
          return st.battery
        case 'temp':
          return st.tempC
        case 'signal':
          return st.signal
        case 'contact':
          // in contact first, then by time to the next pass
          return c ? (c.active ? -1 : c.aos) : Infinity
      }
    }
    const list = FLEET.filter((d) => !only || statusOf(d.id) === only)
    return list.sort((a, b) => {
      const va = value(a.id)
      const vb = value(b.id)
      return (va < vb ? -1 : va > vb ? 1 : 0) * sort.dir
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [states, contacts, sort, only])

  const all = FLEET.map((d) => states[d.id]).filter(Boolean)
  const inContact = FLEET.filter((d) => contacts[d.id]?.active).length
  const inEclipse = all.filter((x) => !x.sunlit).length
  const meanLink = all.reduce((a, x) => a + x.signal, 0) / all.length
  const counts = STATUS_ORDER.map((st) => ({ st, n: FLEET.filter((d) => statusOf(d.id) === st).length }))
    .filter((c) => c.n > 0 || c.st === only)

  const sortBy = (key: SortKey) => setSort((cur) => (cur.key === key ? { key, dir: cur.dir === 1 ? -1 : 1 } : { key, dir: key === 'name' || key === 'contact' ? 1 : -1 }))

  return (
    <section className={`panel ${ui.panel} ${ui.wide}`} data-part="fleetTable">
      <header className={ui.head}>
        <h2 className={ui.title}>Fleet</h2>
        <span className={ui.sub}>{FLEET.length} spacecraft</span>
        <span className={ui.spacer} />
        <div className={s.filters} role="group" aria-label="Filter by state">
          {counts.map(({ st, n }) => (
            <button key={st} className={s.filter} aria-pressed={only === st} onClick={() => setOnly(only === st ? null : st)}>
              <StatusDot status={st} />
              <span className="mono">{n}</span>
              <span>{STATUS_LABEL[st]}</span>
            </button>
          ))}
        </div>
      </header>

      <div className={ui.kpis}>
        <div className={ui.kpi}>
          <span className={ui.kpiLabel}>In contact</span>
          <span className={`mono ${ui.kpiValue}`}>
            {inContact}
            <span className={ui.kpiUnit}>of {FLEET.length}</span>
          </span>
        </div>
        <div className={ui.kpi}>
          <span className={ui.kpiLabel}>In eclipse</span>
          <span className={`mono ${ui.kpiValue}`}>
            {inEclipse}
            <span className={ui.kpiUnit}>of {FLEET.length}</span>
          </span>
        </div>
        <div className={ui.kpi}>
          <span className={ui.kpiLabel}>Mean link</span>
          <span className={`mono ${ui.kpiValue}`}>
            {meanLink.toFixed(0)}
            <span className={ui.kpiUnit}>%</span>
          </span>
        </div>
        <div className={ui.kpi}>
          <span className={ui.kpiLabel}>Next pass</span>
          <span className={`mono ${ui.kpiValue}`}>
            {(() => {
              const soon = FLEET.map((d) => contacts[d.id]).filter((c) => c && !c.active).sort((a, b) => a!.aos - b!.aos)[0]
              return soon ? hhmm(soon.aos) : '—'
            })()}
            <span className={ui.kpiUnit}>UTC</span>
          </span>
        </div>
      </div>

      {/* each row is one button (it opens the craft), so this is a sortable list of buttons, not an ARIA table */}
      <div className={s.table} role="group" aria-label="Fleet">
        <div className={`${s.row} ${s.headRow}`}>
          {COLUMNS.map((c) => (
            <span key={c.label} className={`${c.align === 'end' ? s.end : ''} ${c.key ? '' : s.plain}`}>
              {c.key ? (
                <button className={s.sort} aria-pressed={sort.key === c.key} aria-label={`Sort by ${c.label.toLowerCase()}`} onClick={() => sortBy(c.key!)}>
                  {c.label}
                  {sort.key === c.key && <Icon name={sort.dir === 1 ? 'up' : 'down'} size={11} />}
                </button>
              ) : (
                c.label
              )}
            </span>
          ))}
        </div>
        <div ref={body} className={`${s.body} fade-scroll`}>
          {only && !rows.length && <Empty icon="check" {...EMPTY_FILTER[only]} action={{ label: 'Show all spacecraft', run: () => setOnly(null) }} />}
          {rows.map((d) => {
            const st = states[d.id]
            if (!st) return null
            const c = contacts[d.id]
            const hot = st.tempC > THERMAL_RANGE.high || st.tempC < THERMAL_RANGE.low
            return (
              <button key={d.id} className={`${s.row} ${s.item}`} aria-current={d.id === selectedId} onClick={() => showCraft(d.id)}>
                <span className={s.name}>
                  <StatusDot status={st.status} />
                  <span>
                    {d.name}
                    <span className={s.cls}>{CLASS_LABEL[d.cls]}</span>
                  </span>
                </span>
                <span className={`${s.dim} ${s.mode}`}>{MODE_LABEL[d.mode]}</span>
                <span className={`mono ${s.end}`} data-label="Altitude">
                  {Math.round(st.altitudeKm).toLocaleString('en-US')}
                  <span className={s.unit}>km</span>
                </span>
                <span className={s.battery} data-label="Battery">
                  <TickScale value={st.battery} ticks={14} />
                  <span className="mono">{st.battery.toFixed(0)}</span>
                  <Icon name={st.sunlit ? 'sun' : 'shade'} size={12} />
                </span>
                <span className={`mono ${s.end} ${hot ? ui.warn : ''}`} data-label="Thermal">
                  {st.tempC.toFixed(1)}
                  <span className={s.unit}>°C</span>
                </span>
                <span className={s.link} data-label="Link">
                  <SignalBars value={st.signal} />
                  <span className="mono">{st.signal.toFixed(0)}</span>
                </span>
                <span className={s.contact}>
                  {!c ? (
                    <span className={ui.muted}>none in 7 h</span>
                  ) : c.active ? (
                    <>
                      <span className={ui.live}>Live</span>
                      <span className={s.dim}>
                        {c.station} · until {hhmm(c.los)}
                      </span>
                    </>
                  ) : (
                    <>
                      <span className="mono">{hhmm(c.aos)}</span>
                      <span className={s.dim}>
                        {c.station} · {inText(c.aos - t)}
                      </span>
                    </>
                  )}
                </span>
              </button>
            )
          })}
        </div>
      </div>
    </section>
  )
}
