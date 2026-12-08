import { useEffect, useLayoutEffect, useRef } from 'react'
import gsap from 'gsap'
import { CLASS_LABEL, FLEET, FLEET_BY_ID } from '../data/fleet'
import type { SatState } from '../sim/model'
import type { Incident } from '../sim/incident'
import { useSim } from '../sim/store'
import { onBoot } from '../lib/boot'
import { frame } from '../lib/frame'
import { useCard } from '../lib/phoneCard'
import { IncidentBar } from './IncidentBar'
import { SatellitePanel } from './SatellitePanel'
import { StatusDot } from './Status'
import { Icon } from './Icon'
import s from './PhoneOverview.module.css'

/** Spacecraft as a row of chips: tap one to open its card. The selected chip stays in view. */
function Chips({ states, onPick }: { states: Record<string, SatState>; onPick: (id: string) => void }) {
  const row = useRef<HTMLDivElement>(null)
  const selectedId = useSim((st) => st.selectedId)
  useEffect(() => {
    const r = row.current
    const chip = r?.querySelector<HTMLElement>(`[data-id="${selectedId}"]`)
    if (!r || !chip) return
    r.scrollTo({ left: chip.offsetLeft - (r.clientWidth - chip.offsetWidth) / 2, behavior: 'smooth' })
  }, [selectedId])
  return (
    <div ref={row} className={s.chips} role="group" aria-label="Spacecraft">
      {FLEET.map((d) => (
        <button
          key={d.id}
          data-id={d.id}
          aria-pressed={d.id === selectedId}
          className={s.chip}
          onClick={() => onPick(d.id)}
        >
          <StatusDot status={states[d.id]?.status ?? 'nominal'} />
          {d.name}
        </button>
      ))}
    </div>
  )
}

/**
 * The selected craft's card as a sheet. Open, it covers most of the screen; closed, it folds
 * down into a bar above the time dock that still says which craft is selected and how it is,
 * so it opens again with a tap or a swipe up. A tap or swipe down on the grip, the backdrop or
 * Esc close it.
 */
function Sheet({ states }: { states: Record<string, SatState> }) {
  const open = useCard((st) => st.open)
  const setOpen = useCard((st) => st.setOpen)
  const el = useRef<HTMLDivElement>(null)
  const backdrop = useRef<HTMLDivElement>(null)
  const peek = useRef<HTMLDivElement>(null)
  const body = useRef<HTMLDivElement>(null)
  const first = useRef(true)
  const drag = useRef<{ y: number; dy: number } | null>(null)
  const id = useSim((st) => st.selectedId)
  const def = FLEET_BY_ID[id]
  const st = states[id]

  // closed: a bar resting on the dock; open: from under the brand row down to the bottom edge
  const geom = (o: boolean) => {
    const dock = document.querySelector('[data-dock]')?.getBoundingClientRect()
    const above = dock ? innerHeight - dock.top + 8 : 80
    // open, it stops short of the header so the globe still shows above it
    const top = Math.round(Math.max(120, innerHeight * 0.17))
    return o ? { bottom: 8, height: innerHeight - top - 8 } : { bottom: above, height: 60 }
  }

  useLayoutEffect(() => {
    const g = geom(open)
    const tl = gsap.timeline({ defaults: { overwrite: 'auto' } })
    if (first.current) {
      first.current = false
      gsap.set(el.current, { ...g, y: 0 })
      gsap.set(body.current, { autoAlpha: 0 })
      gsap.set(backdrop.current, { autoAlpha: 0 })
      return
    }
    tl.to(el.current, { ...g, y: 0, duration: open ? 0.6 : 0.5, ease: open ? 'expo.out' : 'power3.inOut' }, 0)
      .to(backdrop.current, { autoAlpha: open ? 1 : 0, duration: 0.4, ease: 'power2.out' }, 0)
      .to(peek.current, { autoAlpha: open ? 0 : 1, duration: open ? 0.18 : 0.3, ease: 'power2.out' }, open ? 0 : 0.25)
      .to(body.current, { autoAlpha: open ? 1 : 0, y: open ? 0 : 12, duration: open ? 0.45 : 0.2, ease: 'power2.out' }, open ? 0.12 : 0)
    if (open) body.current?.scrollTo(0, 0)
    return () => void tl.kill()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  // a screen that leaves takes its open card with it
  useEffect(() => () => useCard.getState().setOpen(false), [])

  // keep the geometry right through rotation and resizes
  useEffect(() => {
    const f = () => gsap.set(el.current, geom(open))
    addEventListener('resize', f)
    return () => removeEventListener('resize', f)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  useEffect(() => {
    if (!open) return
    const key = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    addEventListener('keydown', key)
    return () => removeEventListener('keydown', key)
  }, [open, setOpen])

  // the grip follows the finger; a short move is a tap, a longer one decides the direction
  const down = (e: React.PointerEvent) => {
    drag.current = { y: e.clientY, dy: 0 }
    ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
  }
  const move = (e: React.PointerEvent) => {
    const d = drag.current
    if (!d) return
    d.dy = e.clientY - d.y
    gsap.set(el.current, { y: open ? Math.max(0, d.dy) : Math.min(0, d.dy) * 0.35 })
  }
  const up = () => {
    const d = drag.current
    drag.current = null
    if (!d) return
    if (Math.abs(d.dy) < 6) return setOpen(!open)
    if (open && d.dy > 70) return setOpen(false)
    if (!open && d.dy < -24) return setOpen(true)
    gsap.to(el.current, { y: 0, duration: 0.35, ease: 'power3.out' })
  }

  return (
    <>
      <div ref={backdrop} className={s.backdrop} onClick={() => setOpen(false)} />
      <section ref={el} className={`panel ${s.sheet}`} data-open={open || undefined} aria-label={`${def.name} details`}>
        <div
          className={s.grip}
          role="button"
          tabIndex={0}
          aria-expanded={open}
          aria-label={open ? `Close ${def.name} details` : `Open ${def.name} details`}
          onPointerDown={down}
          onPointerMove={move}
          onPointerUp={up}
          onPointerCancel={up}
          onKeyDown={(e) => {
            if (e.key !== 'Enter' && e.key !== ' ') return
            e.preventDefault()
            setOpen(!open)
          }}
        >
          <span className={s.handle} />
          <div ref={peek} className={s.peek} aria-hidden={open}>
            <StatusDot status={st?.status ?? 'nominal'} />
            <span className={s.peekName}>{def.name}</span>
            <span className={s.peekMeta}>{CLASS_LABEL[def.cls]}</span>
            <span className={s.peekRight}>
              {st?.contactStation ? (
                <span className={s.peekLive}>
                  <span className={s.liveDot} />
                  {st.contactStation}
                </span>
              ) : (
                st && <span className="mono">{Math.round(st.altitudeKm)} km</span>
              )}
              <Icon name="up" size={14} />
            </span>
          </div>
        </div>
        <div ref={body} className={s.body}>
          <SatellitePanel embedded />
        </div>
      </section>
    </>
  )
}

/**
 * Overview on a phone: the globe takes the screen, and under it sit the incident, a row of
 * spacecraft and the selected craft's card folded into a bar. The globe fills whatever the
 * bottom stack leaves, so there is no dead space when the incident bar is gone.
 */
export function PhoneOverview({ states, incident, onDismiss }: { states: Record<string, SatState>; incident: Incident | null; onDismiss: (key: string) => void }) {
  const root = useRef<HTMLDivElement>(null)
  const stack = useRef<HTMLDivElement>(null)
  const select = useSim((st) => st.select)

  // tell the globe where the stack begins, live, as the incident bar comes and goes
  useLayoutEffect(() => {
    const el = stack.current!
    const doc = document.documentElement
    const f = () => {
      const r = el.getBoundingClientRect()
      // sideways the stack is a column on the right: the globe clears its side, not its top
      const beside = r.left > innerWidth * 0.4
      const bottom = Math.round(innerHeight - (beside ? r.bottom : r.top) + 4)
      const right = beside ? Math.round(innerWidth - r.left + 8) : 0
      const head = document.querySelector('[data-anim="top"]')?.getBoundingClientRect()
      Object.assign(frame, { active: true, top: head ? Math.round(head.bottom - 8) : 104, bottom, right })
      doc.style.setProperty('--phone-bottom', `${bottom}px`)
    }
    f()
    const ro = new ResizeObserver(f)
    ro.observe(el)
    addEventListener('resize', f)
    return () => {
      ro.disconnect()
      removeEventListener('resize', f)
      doc.style.removeProperty('--phone-bottom')
      frame.active = false
      frame.right = 0
    }
  }, [])

  // entrance with the rest of the interface, once the boot screen has gone
  useLayoutEffect(() => {
    const parts = root.current!.querySelectorAll('[data-rise]')
    gsap.set(parts, { opacity: 0, y: 16 })
    return onBoot(() => gsap.to(parts, { opacity: 1, y: 0, duration: 0.8, stagger: 0.08, ease: 'power3.out', delay: 0.6, clearProps: 'opacity,transform' }))
  }, [])

  const pick = (id: string) => {
    select(id)
    useCard.getState().setOpen(true)
  }

  return (
    <div ref={root} className={s.root} data-part="phone">
      <div ref={stack} className={s.stack} data-rise>
        {incident && <IncidentBar incident={incident} variant="float" onDismiss={onDismiss} />}
        <Chips states={states} onPick={pick} />
      </div>
      <div className={s.sheetWrap} data-rise>
        <Sheet states={states} />
      </div>
    </div>
  )
}

/** Fleet and Coverage on a phone: the selected craft's card as the same sheet, folded above the dock. */
export function PhoneCard({ states }: { states: Record<string, SatState> }) {
  return (
    <div className={s.root} data-part="card">
      <div className={s.sheetWrap}>
        <Sheet states={states} />
      </div>
    </div>
  )
}

/** Telemetry and Control on a phone: the craft being worked on, picked from chips under the header. */
export function PhoneChips({ states }: { states: Record<string, SatState> }) {
  const select = useSim((st) => st.select)
  return (
    <div className={s.chipsBar} data-part="chips">
      <Chips states={states} onPick={select} />
    </div>
  )
}
