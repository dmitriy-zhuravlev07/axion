import { create } from 'zustand'
import { FLEET_BY_ID, type SatClass } from '../data/fleet'
import { clock } from './clock'
import { nextContact, passes } from './model'
import { addEffect, removeEffect } from './effects'

export type CommandGroup = 'Attitude' | 'Payload' | 'Power & thermal' | 'Comms'
export const GROUPS: CommandGroup[] = ['Attitude', 'Payload', 'Power & thermal', 'Comms']

export interface CommandDef {
  key: string
  name: string
  group: CommandGroup
  desc: string
  /** Seconds from acknowledgement to completion on board */
  execS: number
  /** Changes the craft's state in a way that is hard to undo: needs a hold to confirm */
  hazardous?: boolean
  /** Only these classes carry the hardware */
  classes?: SatClass[]
  /** Changes the physics the model computes once completed on board */
  physical?: boolean
  /** Where to look for the result once it has run */
  result: CommandResult
}

/** The view that shows what a command changed, and how the link to it reads. */
export type CommandResult = { go: 'telemetry' | 'coverage' | 'globe' | 'map'; label: string }
const SEE = {
  temp: { go: 'telemetry', label: 'Temperature' },
  power: { go: 'telemetry', label: 'Battery' },
  link: { go: 'telemetry', label: 'Link' },
  globe: { go: 'globe', label: 'On the globe' },
  track: { go: 'map', label: 'Ground track' },
  passes: { go: 'coverage', label: 'Passes' },
} satisfies Record<string, CommandResult>

export const CATALOG: CommandDef[] = [
  { key: 'safe-mode', name: 'Enter safe mode', group: 'Attitude', desc: 'Point the arrays at the Sun and suspend payload operations until released.', execS: 40, hazardous: true, result: SEE.power },
  { key: 'nadir', name: 'Nadir pointing', group: 'Attitude', desc: 'Hold the payload facing straight down.', execS: 25, result: SEE.globe },
  { key: 'desat', name: 'Wheel desaturation', group: 'Attitude', desc: 'Unload reaction wheel momentum with the thrusters.', execS: 60, result: SEE.globe },
  { key: 'image', name: 'Image strip', group: 'Payload', desc: 'Capture a 600 km strip along the next ground track.', execS: 90, classes: ['vesper'], result: SEE.track },
  { key: 'survey', name: 'Inspection survey', group: 'Payload', desc: 'Run a lidar and camera survey of the client vehicle.', execS: 120, classes: ['kestrel'], result: SEE.globe },
  { key: 'relay', name: 'Open relay window', group: 'Payload', desc: 'Route customer traffic through this craft for the next pass.', execS: 15, classes: ['lumen', 'atlas'], result: SEE.passes },
  { key: 'radiator-b', name: 'Switch to radiator B', group: 'Power & thermal', desc: 'Move the heat load to the redundant radiator loop.', execS: 45, physical: true, result: SEE.temp },
  { key: 'heaters', name: 'Survival heaters on', group: 'Power & thermal', desc: 'Keep the battery and propellant lines above their minimum.', execS: 10, result: SEE.temp },
  { key: 'recondition', name: 'Battery reconditioning', group: 'Power & thermal', desc: 'Deep-cycle the battery over the next sunlit arc.', execS: 80, hazardous: true, result: SEE.power },
  { key: 'downlink', name: 'Downlink stored data', group: 'Comms', desc: 'Play back the recorder to the ground during the pass.', execS: 30, result: SEE.link },
  { key: 'backup-tx', name: 'Switch to backup transponder', group: 'Comms', desc: 'Swap the radio chain. The link drops for a few seconds.', execS: 20, hazardous: true, result: SEE.link },
  { key: 'ping', name: 'Ping', group: 'Comms', desc: 'Round-trip check of the command chain.', execS: 2, result: SEE.link },
]
export const CMD_BY_KEY = Object.fromEntries(CATALOG.map((c) => [c.key, c])) as Record<string, CommandDef>

export const commandsFor = (cls: SatClass) => CATALOG.filter((c) => !c.classes || c.classes.includes(cls))

export interface Command {
  uid: string
  satId: string
  key: string
  queuedAt: number
  /** When the uplink starts: right away in contact, otherwise at the next acquisition of signal */
  uplinkAt: number | null
  station: string | null
}

export type CommandState = 'queued' | 'uplinking' | 'acknowledged' | 'executed'
export const STATE_STEPS: CommandState[] = ['queued', 'uplinking', 'acknowledged', 'executed']
export const STATE_LABEL: Record<CommandState, string> = {
  queued: 'Queued',
  uplinking: 'Uplink',
  acknowledged: 'Acknowledged',
  executed: 'Executed',
}

const UPLINK_MS = 4000

/** Times of each step, derived from the plan: scrubbing the clock replays them. */
export function timesOf(c: Command) {
  if (c.uplinkAt == null) return null
  const ack = c.uplinkAt + UPLINK_MS
  return { uplink: c.uplinkAt, ack, done: ack + CMD_BY_KEY[c.key].execS * 1000 }
}

export function stateOf(c: Command, t: number): CommandState {
  const x = timesOf(c)
  if (!x || t < x.uplink) return 'queued'
  if (t < x.ack) return 'uplinking'
  if (t < x.done) return 'acknowledged'
  return 'executed'
}

/** Earlier traffic, so the log isn't empty: a few routine commands on each pass of the last day. */
const ROUTINE = ['ping', 'downlink', 'nadir', 'desat']
export function pastTraffic(satId: string, t: number): Command[] {
  const past = passes(satId, t - 24 * 3600e3, t)
    .filter((p) => p.los < t && p.los - p.aos > 120e3)
    .slice(-10)
  return past.flatMap((p, i) => {
    const keys = i % 2 ? ['ping', ROUTINE[(i + p.aos / 6e4) % 4 | 0]] : ['ping', 'downlink']
    return keys.map((key, j) => ({
      uid: `past-${satId}-${p.aos}-${j}`,
      satId,
      key,
      queuedAt: p.aos - 600e3,
      uplinkAt: p.aos + 30e3 + j * 45e3,
      station: p.station,
    }))
  })
}

let seq = 0

interface CommandStore {
  list: Command[]
  queue: (satId: string, key: string) => Command
  cancel: (uid: string) => void
}

export const useCommands = create<CommandStore>((set, get) => ({
  list: [],
  queue: (satId, key) => {
    const t = clock.t
    let uplinkAt: number | null = null
    let station: string | null = null
    // In contact: uplink a moment from now; otherwise shortly after the next pass opens.
    // One at a time: a command waits for the one before it in the same pass to be acknowledged.
    // If that leaves no time to finish the uplink before loss of signal, it goes on the next pass.
    let from = t
    let pass = nextContact(satId, t)
    for (let tries = 0; pass && tries < 4; tries++) {
      const p = pass
      let at = tries === 0 ? (p.active ? t + 1500 : p.aos + 20e3) : Math.max(p.aos, from) + 20e3
      for (const x of get().list) if (x.satId === satId && x.uplinkAt != null && x.uplinkAt <= p.los) at = Math.max(at, x.uplinkAt + UPLINK_MS + 1500)
      station = p.station
      if (at + UPLINK_MS <= p.los) {
        uplinkAt = at
        break
      }
      from = p.los
      pass = nextContact(satId, p.los)
    }
    const c: Command = { uid: `cmd-${++seq}`, satId, key, queuedAt: t, uplinkAt, station: uplinkAt == null ? null : station }
    if (CMD_BY_KEY[key].physical && uplinkAt != null) addEffect({ uid: c.uid, satId, key, at: timesOf(c)!.done })
    set((s) => ({ list: [...s.list, c] }))
    return c
  },
  cancel: (uid) => {
    removeEffect(uid)
    set((s) => ({ list: s.list.filter((c) => c.uid !== uid) }))
  },
}))

export const satName = (id: string) => FLEET_BY_ID[id].name
