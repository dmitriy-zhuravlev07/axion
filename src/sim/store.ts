import { create } from 'zustand'
import { webglOK } from '../lib/boot'

export const SPEEDS = [1, 10, 100, 1000]

export type View = 'globe' | 'map'
export type Tab = 'overview' | 'fleet' | 'coverage' | 'telemetry' | 'control'

interface SimState {
  selectedId: string
  speedIx: number
  playing: boolean
  view: View
  /** The globe can be drawn; false without WebGL or after the renderer failed */
  gl: boolean
  tab: Tab
  /** Command picked in Control, also set from the alert banner and the palette */
  picked: string | null
  paletteOpen: boolean
  /** The operator signed out: the console is locked behind the signed-out screen */
  signedOut: boolean
  select: (id: string) => void
  setSpeedIx: (ix: number) => void
  togglePlay: () => void
  setView: (v: View) => void
  /** The globe could not be drawn: stay on the map from now on */
  loseGL: () => void
  setTab: (t: Tab) => void
  pick: (key: string | null) => void
  /** Open Control for a craft with a command ready to send */
  prepare: (id: string, key: string) => void
  setPalette: (open: boolean) => void
  setSignedOut: (v: boolean) => void
}

/** UI-facing state. Simulated time itself lives in `clock` so it can tick every frame without re-rendering React. */
export const useSim = create<SimState>((set, get) => ({
  selectedId: 'vesper-2',
  speedIx: 0,
  playing: true,
  view: webglOK ? 'globe' : 'map',
  gl: webglOK,
  tab: 'overview',
  picked: null,
  paletteOpen: false,
  signedOut: false,
  select: (selectedId) => set((s) => (s.selectedId === selectedId ? {} : { selectedId, picked: null })),
  setSpeedIx: (speedIx) => set({ speedIx: Math.max(0, Math.min(SPEEDS.length - 1, speedIx)) }),
  togglePlay: () => set((s) => ({ playing: !s.playing })),
  setView: (view) => set({ view: view === 'globe' && !get().gl ? 'map' : view }),
  loseGL: () => set({ gl: false, view: 'map' }),
  setTab: (tab) => set({ tab }),
  pick: (picked) => set({ picked }),
  prepare: (selectedId, picked) => set({ selectedId, picked, tab: 'control' }),
  setPalette: (paletteOpen) => set({ paletteOpen }),
  setSignedOut: (signedOut) => set({ signedOut, paletteOpen: false }),
}))
