import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Canvas } from '@react-three/fiber'
import type { Raycaster } from 'three'
import gsap from 'gsap'
import { useGSAP } from '@gsap/react'
import { FLEET, FLEET_BY_ID, type Status } from './data/fleet'
import { useFleetStates } from './sim/hooks'
import { useSim, type Tab } from './sim/store'
import { Globe } from './globe/Globe'
import { FlatMap } from './map/FlatMap'
import { overlay } from './globe/overlay'
import { TopBar } from './components/TopBar'
import { FleetPanel } from './components/FleetPanel'
import { SatellitePanel } from './components/SatellitePanel'
import { TimeDock } from './components/TimeDock'
import { IncidentBar } from './components/IncidentBar'
import { Toasts, useToasts } from './components/Toasts'
import { durText, hhmm } from './lib/format'
import { findAlert, useIncident } from './sim/incident'
import { warmPasses } from './sim/model'
import { clock } from './sim/clock'
import { CommandPalette } from './components/CommandPalette'
import { useHotkeys } from './lib/hotkeys'
import { bootDone, onBoot } from './lib/boot'
import { GlBoundary } from './components/GlBoundary'
import { PartBoundary } from './components/PartBoundary'
import { PhoneCard, PhoneChips, PhoneOverview } from './components/PhoneOverview'
import { SignedOut } from './components/SignedOut'
import { usePhone } from './lib/media'
import { FleetTable } from './screens/FleetTable'
import { Coverage } from './screens/Coverage'
import { Telemetry } from './screens/Telemetry'
import { Control } from './screens/Control'
import s from './App.module.css'

gsap.registerPlugin(useGSAP)

/**
 * What each tab puts on screen. Fleet-wide screens take the list's place and keep the selected
 * spacecraft's card; single-spacecraft screens keep the list and take the card's place.
 * The time dock stays in the centre column on every tab, so it never moves.
 */
type Part = 'fleet' | 'sat' | 'alert' | 'phone' | 'chips' | 'card' | 'fleetTable' | 'coverage' | 'telemetry' | 'control'
const LAYOUT: Record<Tab, { parts: Part[] }> = {
  // On phones the side panels give way: `phone` is Overview's own layout, `chips` stand in for
  // the list and `card` is the selected craft's card as a sheet
  overview: { parts: ['fleet', 'sat', 'alert', 'phone'] },
  fleet: { parts: ['fleetTable', 'sat', 'card'] },
  coverage: { parts: ['coverage', 'sat', 'card'] },
  telemetry: { parts: ['fleet', 'chips', 'telemetry'] },
  control: { parts: ['fleet', 'chips', 'control'] },
}
const PHONE_ONLY: Part[] = ['phone', 'chips', 'card']
const DESKTOP_ONLY: Part[] = ['fleet', 'sat', 'alert']

const RAYCAST = { params: { Points: { threshold: 0.06 } } } as unknown as Partial<Raycaster>

export default function App() {
  const scope = useRef<HTMLDivElement>(null)
  const states = useFleetStates(2)
  useHotkeys()
  const selectedId = useSim((st) => st.selectedId)
  const view = useSim((st) => st.view)
  const gl = useSim((st) => st.gl)
  // Each view renders only while it is on screen (or animating in/out).
  const [globeLive, setGlobeLive] = useState(view === 'globe')
  const [mapLive, setMapLive] = useState(view === 'map')
  const mapFirst = useRef(view === 'map')
  const stage = useRef<HTMLDivElement>(null)
  const mapLayer = useRef<HTMLDivElement>(null)
  const labels = useRef<HTMLDivElement>(null)
  const lastView = useRef(view)
  const world = useRef<HTMLDivElement>(null)
  const tab = useSim((st) => st.tab)
  const phone = usePhone()
  // The tab on screen lags the selected one while the old screen leaves.
  const [shown, setShown] = useState<Tab>(tab)
  const prevShown = useRef<Tab>(tab)
  const leavingNow = useRef(false)
  const [dismissed, setDismissed] = useState<string[]>([])

  const statuses = useMemo(
    () => Object.fromEntries(FLEET.map((d) => [d.id, states[d.id]?.status ?? 'nominal'])) as Record<string, Status>,
    [states],
  )

  // The most pressing deviation in the fleet becomes the incident, followed to recovery.
  const alert = useMemo(() => findAlert(states), [states])
  const found = useIncident(alert, states)
  const incident = found && !dismissed.includes(found.key) ? found : null
  const dismiss = (key: string) => setDismissed((d) => (d.includes(key) ? d : [...d, key]))
  // recovery seen as it happens gets a confirmation; the bars close themselves
  const lastPhase = useRef(found?.phase)
  useEffect(() => {
    const was = lastPhase.current
    lastPhase.current = found?.phase
    if (found?.phase !== 'resolved' || !was || was === 'resolved') return
    const took = found.times ? ` · ${durText((found.eta ?? found.times.done) - found.times.done)} after ${found.cmd.name}` : ''
    useToasts.getState().push({
      title: `${found.name} is back to nominal`,
      body: `${found.metric.value.toFixed(1)} ${found.metric.unit} at ${hhmm(found.eta ?? found.times!.done)}${took}`,
    })
  }, [found])

  // Entrance: the globe settles first, then the interface assembles around it. It waits behind
  // the boot screen until the first frame is drawn, so nothing plays unseen.
  useGSAP(
    () => {
      const tl = gsap.timeline({ defaults: { ease: 'power3.out' }, paused: true })
      const off = onBoot(() => tl.play())
      tl.from('[data-anim="globe"]', { opacity: 0, duration: 2, ease: 'power2.out' })
        .from('[data-anim="top"] > *', { y: -14, opacity: 0, duration: 0.8, stagger: 0.08 }, 0.35)
        .from('[data-anim="left"]', { x: -28, opacity: 0, duration: 1 }, 0.5)
        .from('[data-anim="right"]', { x: 28, opacity: 0, duration: 1 }, 0.58)
        .from('[data-anim="row"]', { opacity: 0, x: -6, duration: 0.5, stagger: 0.035 }, 0.8)
        .from('[data-anim="dock"]', { y: 18, opacity: 0, duration: 0.9 }, 0.75)
        .from('[data-anim="label"]', { opacity: 0, duration: 0.6 }, 1.6)
        .from('[data-anim="alert"]', { y: -10, opacity: 0, duration: 0.8 }, 2)
      return off
    },
    { scope },
  )
  // Without the globe the map is the first frame; and boot never hangs on a renderer that stalls.
  useEffect(() => {
    if (!gl) requestAnimationFrame(() => bootDone())
    const id = setTimeout(bootDone, 8000)
    // with the first frame up, prepare what the other screens will ask for
    const off = onBoot(() => warmPasses(() => clock.t))
    return () => {
      clearTimeout(id)
      off()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  const glFailed = (e: unknown) => {
    console.warn('Globe renderer failed, showing the map', e)
    useSim.getState().loseGL()
    bootDone()
    useToasts.getState().push({ title: 'Globe unavailable', body: 'This browser could not start WebGL, so the map is shown instead' })
  }

  // Globe ↔ map: the globe dissolves while the map unrolls from the centre line, and back.
  useEffect(() => {
    // runs only on a real switch (not on mount, nor on StrictMode's second mount in dev)
    if (lastView.current === view) return
    lastView.current = view
    // a switch during the entrance must not be undone by its still-pending fades
    gsap.killTweensOf([stage.current, labels.current, mapLayer.current])
    const tl = gsap.timeline({ defaults: { overwrite: 'auto' } })
    if (view === 'map') {
      setMapLive(true)
      tl.to([stage.current, labels.current], { opacity: 0, duration: 0.6, ease: 'power2.in' })
        .fromTo(
          mapLayer.current,
          { opacity: 0, clipPath: 'inset(0% 50% 0% 50%)' },
          { opacity: 1, clipPath: 'inset(0% 0% 0% 0%)', duration: 0.9, ease: 'power3.inOut' },
          0.25,
        )
        .add(() => setGlobeLive(false))
    } else {
      setGlobeLive(true)
      tl.to(mapLayer.current, { opacity: 0, clipPath: 'inset(0% 50% 0% 50%)', duration: 0.6, ease: 'power3.in' })
        .to([stage.current, labels.current], { opacity: 1, duration: 0.8, ease: 'power2.out' }, 0.3)
        .add(() => setMapLive(false))
    }
    return () => {
      tl.kill()
    }
  }, [view])

  // Screen change: parts that go away fade out, then the new layout settles in.
  const part = (p: Part) => scope.current?.querySelector(`[data-part="${p}"]`)
  useEffect(() => {
    const next = LAYOUT[tab].parts
    const leaving = LAYOUT[shown].parts.filter((p) => !next.includes(p)).map(part).filter(Boolean)
    const staying = LAYOUT[shown].parts.filter((p) => next.includes(p)).map(part).filter(Boolean)
    const tl = gsap.timeline()
    // the globe or map stays as a quiet backdrop behind the workspaces
    tl.to(world.current, { opacity: tab === 'overview' ? 1 : 0.32, scale: tab === 'overview' ? 1 : 0.97, duration: 0.7, ease: 'power2.inOut' }, 0)
    // a quick change of mind: parts that had started to leave come back
    if (leavingNow.current && staying.length) tl.to(staying, { opacity: 1, y: 0, duration: 0.2, overwrite: true }, 0)
    leavingNow.current = false
    if (tab === shown) return () => void tl.kill()
    leavingNow.current = true
    if (leaving.length) tl.to(leaving, { opacity: 0, y: 8, duration: 0.22, ease: 'power2.in', overwrite: true }, 0)
    tl.add(() => {
      leavingNow.current = false
      setShown(tab)
    })
    return () => void tl.kill()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab])

  useLayoutEffect(() => {
    if (prevShown.current === shown) return
    const entering = LAYOUT[shown].parts.filter((p) => !LAYOUT[prevShown.current].parts.includes(p)).map(part).filter(Boolean)
    prevShown.current = shown
    gsap.fromTo(entering, { opacity: 0, y: 10 }, { opacity: 1, y: 0, duration: 0.55, stagger: 0.06, ease: 'power3.out', overwrite: true, clearProps: 'opacity,transform' })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shown])

  const on = (p: Part) => LAYOUT[shown].parts.includes(p) && (PHONE_ONLY.includes(p) ? phone : !(phone && DESKTOP_ONLY.includes(p)))

  return (
    <div
      ref={scope}
      className={s.app}
      data-layout={phone ? (shown === 'overview' ? 'phone-overview' : 'phone-page') : undefined}
      data-card={on('card') || undefined}
    >
      <div ref={world} className={s.world}>
      <div ref={stage} className={s.stage} data-anim="globe">
        {gl && (
          <GlBoundary onFail={glFailed}>
            <Canvas
              camera={{ fov: 35 }}
              dpr={[1, 2]}
              gl={{ antialias: true }}
              raycaster={RAYCAST}
              frameloop={globeLive ? 'always' : 'never'}
              // two frames in, the globe is on screen: let the boot screen go
              onCreated={() => requestAnimationFrame(() => requestAnimationFrame(bootDone))}
            >
              <Globe statuses={statuses} contactStation={states[selectedId]?.contactStation ?? null} />
            </Canvas>
          </GlBoundary>
        )}
      </div>
      <div
        ref={mapLayer}
        className={s.mapLayer}
        style={{ opacity: mapFirst.current ? 1 : 0, visibility: mapLive ? 'visible' : 'hidden' }}
        data-anim={mapFirst.current ? 'globe' : undefined}
      >
        <FlatMap statuses={statuses} contactStation={states[selectedId]?.contactStation ?? null} active={mapLive} />
      </div>
      <div className={s.vignette} />
      <div ref={labels} className={s.labelLayer} data-anim="label" style={{ visibility: globeLive ? 'visible' : 'hidden' }}>
        <div className={s.satLabel} ref={(el) => void (overlay.label = el)}>
          <span>{FLEET_BY_ID[selectedId].name}</span>
        </div>
        <div className={`${s.satLabel} ${s.hoverLabel}`} ref={(el) => void (overlay.hover = el)} style={{ opacity: 0 }}>
          <span />
        </div>
      </div>
      </div>
      <div className={s.ui}>
        <TopBar incident={found} />
        {/* phones: the globe's share of the first screen, which touches pass through to */}
        <div className={s.globeSpace} aria-hidden />
        {on('chips') && (
          <PartBoundary part="chips">
            <PhoneChips states={states} />
          </PartBoundary>
        )}
        {on('fleet') && (
          <PartBoundary part="fleet">
            <FleetPanel states={states} />
          </PartBoundary>
        )}
        {on('fleetTable') && (
          <PartBoundary part="fleetTable">
            <FleetTable states={states} />
          </PartBoundary>
        )}
        {on('coverage') && (
          <PartBoundary part="coverage">
            <Coverage states={states} />
          </PartBoundary>
        )}
        {on('telemetry') && (
          <PartBoundary part="telemetry">
            <Telemetry incident={incident} onDismiss={dismiss} />
          </PartBoundary>
        )}
        {on('control') && (
          <PartBoundary part="control">
            <Control incident={incident} onDismiss={dismiss} />
          </PartBoundary>
        )}
        {on('sat') && (
          <PartBoundary part="sat">
            <SatellitePanel />
          </PartBoundary>
        )}
        {on('card') && (
          <PartBoundary part="card">
            <PhoneCard states={states} />
          </PartBoundary>
        )}
        {on('phone') && (
          <PartBoundary part="phone">
            <PhoneOverview states={states} incident={incident} onDismiss={dismiss} />
          </PartBoundary>
        )}
        {on('alert') && incident && (
          <PartBoundary part="alert">
            <IncidentBar incident={incident} variant="float" onDismiss={dismiss} />
          </PartBoundary>
        )}
        <TimeDock />
      </div>
      <Toasts />
      <CommandPalette statuses={statuses} />
      <SignedOut />
    </div>
  )
}
