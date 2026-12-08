import { useRef, useState } from 'react'
import { useScrollFade } from '../lib/scrollFade'
import { CLASS_LABEL, CLASS_NAME, CLASS_ORDER, EMPTY_FILTER, FLEET, STATUS_LABEL, type Status } from '../data/fleet'
import type { SatState } from '../sim/model'
import { useSim } from '../sim/store'
import { SignalBars, StatusDot } from './Status'
import { Empty } from './Empty'
import s from './FleetPanel.module.css'

const ORDER: Status[] = ['nominal', 'attention', 'standby']

export function FleetPanel({ states }: { states: Record<string, SatState> }) {
  const selectedId = useSim((st) => st.selectedId)
  const select = useSim((st) => st.select)
  const groups = useRef<HTMLDivElement>(null)
  useScrollFade(groups)
  // Filtering by state is the useful cut here; the class is already the grouping.
  const [only, setOnly] = useState<Status | null>(null)
  const statusOf = (id: string) => states[id]?.status ?? 'nominal'
  const counts = ORDER.map((st) => ({ st, n: FLEET.filter((x) => statusOf(x.id) === st).length }))
    // a filter that empties out keeps its chip, so it can be turned off
    .filter((c) => c.n > 0 || c.st === only)
  const visible = only ? FLEET.filter((x) => statusOf(x.id) === only) : FLEET

  return (
    <aside className={`panel ${s.panel}`} data-anim="left" data-part="fleet">
      <header className={s.head}>
        <h2 className={s.title}>Fleet</h2>
        <span className={s.sub}>{FLEET.length} spacecraft</span>
      </header>

      <div className={s.health}>
        <div className={s.healthBar} aria-hidden>
          {[...FLEET]
            .sort((a, b) => ORDER.indexOf(statusOf(a.id)) - ORDER.indexOf(statusOf(b.id)))
            .map((x) => (
              <span key={x.id} className={`${s.tick} ${s[statusOf(x.id)]} ${only && only !== statusOf(x.id) ? s.muted : ''}`} />
            ))}
        </div>
        <div className={s.filters} role="group" aria-label="Filter by state">
          {counts.map(({ st, n }) => (
            <button key={st} className={s.filter} aria-pressed={only === st} onClick={() => setOnly(only === st ? null : st)}>
              <StatusDot status={st} />
              <span className="mono">{n}</span>
              <span>{STATUS_LABEL[st]}</span>
            </button>
          ))}
        </div>
      </div>

      <div ref={groups} className={`${s.groups} fade-scroll`}>
        {only && !visible.length && <Empty icon="check" {...EMPTY_FILTER[only]} action={{ label: 'Show all spacecraft', run: () => setOnly(null) }} />}
        {CLASS_ORDER.map((cls) => {
          const items = visible.filter((x) => x.cls === cls)
          if (!items.length) return null
          return (
            <section key={cls} className={s.group}>
              <h3 className="micro">
                {CLASS_NAME[cls]} · {CLASS_LABEL[cls]}
              </h3>
              <ul>
                {items.map((x) => {
                  const st = states[x.id]
                  return (
                    <li key={x.id} data-anim="row">
                      <button className={s.row} aria-current={x.id === selectedId} onClick={() => select(x.id)}>
                        <StatusDot status={statusOf(x.id)} />
                        <span className={s.name}>{x.name}</span>
                        <span className={`mono ${s.alt}`}>{st ? Math.round(st.altitudeKm).toLocaleString('en-US') : '—'} km</span>
                        <SignalBars value={st?.signal ?? 0} />
                      </button>
                    </li>
                  )
                })}
              </ul>
            </section>
          )
        })}
      </div>
    </aside>
  )
}
