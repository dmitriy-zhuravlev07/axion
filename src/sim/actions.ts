import { FLEET } from '../data/fleet'
import { clock, glideTo, goLive, isGliding } from './clock'
import { nextContact } from './model'
import { useSim, type Tab } from './store'
import type { CommandResult } from './commands'

/** The uplink a Skip is heading for, so its button can show that it is on the way. */
let skipping: number | null = null
/** A Skip to this uplink is under way: the clock is travelling, or waiting the last seconds before it. */
export const skipBusy = (at: number, now: number) => skipping === at && now < at && (isGliding() || at - now <= 5e3)

export const TAB_ORDER: Tab[] = ['overview', 'fleet', 'coverage', 'telemetry', 'control']
export const TAB_LABEL: Record<Tab, string> = {
  overview: 'Overview',
  fleet: 'Fleet',
  coverage: 'Coverage',
  telemetry: 'Telemetry',
  control: 'Control',
}

/** Everything the keyboard and the command palette can do, in one place. */
export const act = {
  tab: (t: Tab) => useSim.getState().setTab(t),
  toggleView: () => {
    const { view, setView, tab, setTab } = useSim.getState()
    // the globe and the map live on Overview
    if (tab !== 'overview') setTab('overview')
    setView(view === 'globe' ? 'map' : 'globe')
  },
  setView: (v: 'globe' | 'map') => {
    useSim.getState().setTab('overview')
    useSim.getState().setView(v)
  },
  playPause: () => useSim.getState().togglePlay(),
  faster: () => useSim.getState().setSpeedIx(useSim.getState().speedIx + 1),
  slower: () => useSim.getState().setSpeedIx(useSim.getState().speedIx - 1),
  live: () => goLive(),
  shift: (ms: number) => glideTo(clock.t + ms),
  /** Previous or next spacecraft in fleet order */
  step: (dir: 1 | -1) => {
    const { selectedId, select } = useSim.getState()
    const i = FLEET.findIndex((d) => d.id === selectedId)
    select(FLEET[(i + dir + FLEET.length) % FLEET.length].id)
  },
  /** Open the view that shows what a command changed on this craft */
  showResult: (satId: string, r: CommandResult) => {
    useSim.getState().select(satId)
    if (r.go === 'globe' || r.go === 'map') act.setView(r.go)
    else useSim.getState().setTab(r.go)
  },
  /** Bring the clock to just before a queued command goes up */
  skipToUplink: (at: number) => {
    skipping = at
    glideTo(at - 3e3)
  },
  /** Move the clock to just before the craft's next acquisition of signal */
  skipToPass: (id: string) => {
    const n = nextContact(id, clock.t)
    if (n && !n.active) glideTo(n.aos - 5e3)
  },
}
