import { useRef } from 'react'
import gsap from 'gsap'
import { useGSAP } from '@gsap/react'
import { CLASS_LABEL, FLEET_BY_ID, MODE_LABEL, type SatClass, type Status } from '../data/fleet'
import atlasImg from '../assets/sats/atlas.webp'
import kestrelImg from '../assets/sats/kestrel.webp'
import lumenImg from '../assets/sats/lumen.webp'
import vesperImg from '../assets/sats/vesper.webp'
import { THERMAL_RANGE, periodMin } from '../sim/model'
import { useSatView } from '../sim/hooks'
import { useSim } from '../sim/store'
import { hhmm, inText } from '../lib/format'
import { reducedMotion } from '../lib/media'
import { CountUp } from './CountUp'
import { Icon } from './Icon'
import { StatusPill } from './Status'
import { LinkChart } from './LinkChart'
import { RangeScale, TickScale } from './Scales'
import s from './SatellitePanel.module.css'

const RENDER: Record<SatClass, string> = { lumen: lumenImg, vesper: vesperImg, kestrel: kestrelImg, atlas: atlasImg }

/** Spacecraft render over a status-coloured orb. It drifts slowly; a new class slides in. */
function Visual({ cls, status }: { cls: SatClass; status: Status }) {
  const float = useRef<HTMLDivElement>(null)
  const img = useRef<HTMLImageElement>(null)
  const first = useRef(true)

  useGSAP(() => {
    // an endless drift is pure decoration: left out for visitors who reduce motion
    if (reducedMotion()) return
    gsap.to(float.current, { y: -3, rotation: -0.8, duration: 4.5, ease: 'sine.inOut', yoyo: true, repeat: -1 })
  })
  useGSAP(
    () => {
      gsap.from(img.current, {
        opacity: 0,
        x: 18,
        scale: 0.94,
        duration: first.current ? 1.2 : 0.7,
        delay: first.current ? 0.8 : 0,
        ease: 'power3.out',
      })
      first.current = false
    },
    { dependencies: [cls] },
  )

  return (
    <div className={`${s.visual} ${s[status] ?? ''}`}>
      <span className={s.orb} />
      <div ref={float} className={s.float}>
        <img ref={img} key={cls} src={RENDER[cls]} alt="" className={s.render} draggable={false} />
      </div>
    </div>
  )
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className={s.row}>
      <dt>{label}</dt>
      <dd>{children}</dd>
    </div>
  )
}

function Num({ value, unit, decimals = 0 }: { value: number; unit: string; decimals?: number }) {
  return (
    <span className="mono">
      <CountUp value={value} decimals={decimals} />
      <span className={s.unit}>{unit}</span>
    </span>
  )
}

/** `embedded`: inside the phone sheet, which brings its own surface and place. */
export function SatellitePanel({ embedded = false }: { embedded?: boolean }) {
  const root = useRef<HTMLElement>(null)
  const id = useSim((st) => st.selectedId)
  const setTab = useSim((st) => st.setTab)
  const def = FLEET_BY_ID[id]
  const { t, state, history, next } = useSatView(id)
  const delta = history[history.length - 1] - history[0]
  const first = useRef(true)

  useGSAP(
    () => {
      const delay = first.current ? 0.9 : 0
      if (!first.current) {
        gsap.fromTo(
          '[data-swap]',
          { opacity: 0, y: 6 },
          { opacity: 1, y: 0, duration: 0.5, stagger: 0.05, ease: 'power2.out', overwrite: true, clearProps: 'opacity,transform' },
        )
      }
      // fromTo with explicit ends: a quick re-selection must not freeze ticks half-faded
      gsap.fromTo(
        '[data-tick]',
        { opacity: 0 },
        { opacity: 1, duration: 0.02, stagger: 0.016, delay: delay + 0.2, overwrite: true, clearProps: 'opacity' },
      )
      first.current = false
    },
    { scope: root, dependencies: [id] },
  )

  const { low, high } = THERMAL_RANGE
  const hot = state.tempC > high || state.tempC < low
  return (
    <aside ref={root} className={embedded ? s.embedded : `panel ${s.panel}`} {...(embedded ? {} : { 'data-anim': 'right', 'data-part': 'sat' })}>
      <Visual cls={def.cls} status={state.status} />

      <header className={s.head} data-swap>
        <div className={s.titles}>
          <h2 className={s.name}>{def.name}</h2>
          <span className={s.meta}>
            {CLASS_LABEL[def.cls]}
            <span className={s.dotSep} />
            {MODE_LABEL[def.mode]} mode
          </span>
        </div>
        <StatusPill status={state.status} />
      </header>

      <section className={s.section} data-swap>
        <h3 className="micro">Orbit</h3>
        <dl className={s.rows}>
          <Row label="Altitude">
            <Num value={state.altitudeKm} unit="km" />
          </Row>
          <Row label="Velocity">
            <Num value={state.velocityKms} decimals={2} unit="km/s" />
          </Row>
          <Row label="Period">
            <Num value={periodMin(id)} decimals={1} unit="min" />
          </Row>
          <Row label="Inclination">
            <Num value={def.inclDeg} decimals={1} unit="°" />
          </Row>
          <Row label={next?.active ? 'Contact' : 'Next contact'}>
            {!next ? (
              <span className={s.contactSub}>none in 7 h</span>
            ) : next.active ? (
              <span className={s.contact}>
                <span className={s.contactSub}>{next.station} · until {hhmm(next.los)}</span>
                <span className={s.live}>Live</span>
              </span>
            ) : (
              <span className={s.contact}>
                <span className={s.contactSub}>
                  {next.station} · {inText(next.aos - t)}
                </span>
                <span className="mono">{hhmm(next.aos)}</span>
              </span>
            )}
          </Row>
        </dl>
      </section>

      <section className={s.section} data-swap>
        <h3 className="micro">Link quality</h3>
        <div className={s.readout}>
          <span className={`mono ${s.bigValue}`}>
            <CountUp value={state.signal} />
            <span className={s.unit}>%</span>
          </span>
          <span className={s.delta} title="Change over the last 60 min, percentage points">
            <Icon name={delta >= 0 ? 'up' : 'down'} size={11} />
            <span className="mono">{Math.abs(delta).toFixed(1)}</span>
          </span>
          <span className={s.caption}>last 60 min</span>
        </div>
        <LinkChart data={history} id={id} />
      </section>

      <section className={s.section} data-swap>
        <h3 className="micro">Power & thermal</h3>
        <div className={s.gauge}>
          <div className={s.gaugeHead}>
            <span className="label">Battery</span>
            <span className={s.state}>
              <Icon name={state.sunlit ? 'sun' : 'shade'} size={13} />
              {state.sunlit ? 'Charging' : 'In eclipse'}
            </span>
            <span className={`mono ${s.gaugeValue}`}>
              <CountUp value={state.battery} />
              <span className={s.unit}>%</span>
            </span>
          </div>
          <TickScale value={state.battery} charging={state.sunlit} />
        </div>
        <div className={s.gauge}>
          <div className={s.gaugeHead}>
            <span className="label">Thermal</span>
            <span className={`${s.state} ${hot ? s.warn : ''}`}>
              {state.tempC > high ? 'Above nominal' : state.tempC < low ? 'Below nominal' : 'Within nominal'}
            </span>
            <span className={`mono ${s.gaugeValue} ${hot ? s.warn : ''}`}>
              <CountUp value={state.tempC} decimals={1} />
              <span className={s.unit}>°C</span>
            </span>
          </div>
          <RangeScale value={state.tempC} {...THERMAL_RANGE} unit="°" />
        </div>
      </section>

      <footer className={s.actions}>
        <button className={s.secondary} onClick={() => setTab('telemetry')}>
          Telemetry
        </button>
        <button className={s.primary} onClick={() => setTab('control')}>
          Send command
        </button>
      </footer>
    </aside>
  )
}
