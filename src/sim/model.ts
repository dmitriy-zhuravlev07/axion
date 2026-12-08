import {
  degreesToRadians,
  ecfToLookAngles,
  eciToEcf,
  eciToGeodetic,
  gstime,
  jday,
  json2satrec,
  propagate,
  shadowFraction,
  sunPos,
  type EciVec3,
  type GeodeticLocation,
  type SatRec,
} from 'satellite.js'
import { FLEET, FLEET_BY_ID, type SatDef, type Status } from '../data/fleet'
import { MIN_ELEVATION_DEG, STATIONS, type Station } from '../data/stations'
import { effectSince } from './effects'

export const RE = 6378.137 // km
const MU = 398600.4418 // km³/s²
const RAD2DEG = 180 / Math.PI
const MIN_EL = degreesToRadians(MIN_ELEVATION_DEG)

// ── Orbits ────────────────────────────────────────────────────────────────────
// Elements are generated for an epoch at app start, so SGP4 stays accurate for the session.

const EPOCH = new Date(Math.floor(Date.now() / 60000) * 60000)

const periodSec = (altKm: number) => 2 * Math.PI * Math.sqrt((RE + altKm) ** 3 / MU)

// Sun-synchronous plane with the descending node at 10:30 local time (ascending at 22:30).
const sunRaDeg = sunPos(jday(EPOCH)).rtasc * RAD2DEG
const ssoRaan = (((sunRaDeg + 157.5) % 360) + 360) % 360

const RECS = new Map<string, SatRec>(
  FLEET.map((d) => [
    d.id,
    json2satrec({
      OBJECT_NAME: d.name,
      OBJECT_ID: `2026-${String(d.norad).slice(-3)}A`,
      EPOCH: EPOCH.toISOString().slice(0, -1),
      MEAN_MOTION: 86400 / periodSec(d.altKm),
      ECCENTRICITY: 0.0001,
      INCLINATION: d.inclDeg,
      RA_OF_ASC_NODE: d.raanDeg === 'sso' ? ssoRaan : d.raanDeg,
      ARG_OF_PERICENTER: 0,
      MEAN_ANOMALY: d.maDeg,
      EPHEMERIS_TYPE: 0,
      CLASSIFICATION_TYPE: 'U',
      NORAD_CAT_ID: d.norad,
      ELEMENT_SET_NO: 999,
      REV_AT_EPOCH: 0,
      BSTAR: 0,
      MEAN_MOTION_DOT: 0,
      MEAN_MOTION_DDOT: 0,
    }),
  ]),
)

export interface Eci {
  pos: EciVec3<number>
  vel: EciVec3<number>
}

export function eciAt(id: string, ms: number): Eci | null {
  const r = propagate(RECS.get(id)!, new Date(ms))
  return r ? { pos: r.position, vel: r.velocity } : null
}

export const gmstAt = (ms: number) => gstime(new Date(ms))

/** Unit vector to the Sun in ECI. */
export function sunDir(ms: number): EciVec3<number> {
  const r = sunPos(jday(new Date(ms))).rsun
  const l = Math.hypot(r.x, r.y, r.z)
  return { x: r.x / l, y: r.y / l, z: r.z / l }
}

export const periodMin = (id: string) => periodSec(FLEET_BY_ID[id].altKm) / 60

// ── Ground stations ───────────────────────────────────────────────────────────

const STATION_GEO: { st: Station; geo: GeodeticLocation }[] = STATIONS.map((st) => ({
  st,
  geo: { latitude: degreesToRadians(st.latDeg), longitude: degreesToRadians(st.lonDeg), height: st.altKm },
}))

/** Highest station above the horizon for a position, with its elevation (rad). */
function bestStation(pos: EciVec3<number>, gmst: number) {
  const ecf = eciToEcf(pos, gmst)
  let best: Station | null = null
  let el = -Math.PI
  for (const { st, geo } of STATION_GEO) {
    const e = ecfToLookAngles(geo, ecf).elevation
    if (e > el) {
      el = e
      best = st
    }
  }
  return { station: best!, el }
}

// ── Telemetry model ───────────────────────────────────────────────────────────

/** Smooth deterministic noise in 0…1, so scrubbing back shows the same values. */
function noise(seed: number, ms: number, periodS = 120) {
  const x = ms / 1000 / periodS
  const i = Math.floor(x)
  const f = x - i
  const h = (n: number) => {
    const v = Math.sin((n + seed * 131.7) * 12.9898) * 43758.5453
    return v - Math.floor(v)
  }
  const s = f * f * (3 - 2 * f)
  return h(i) * (1 - s) + h(i + 1) * s
}

const clamp = (v: number, a = 0, b = 100) => Math.min(b, Math.max(a, v))

/** Link quality: strong and elevation-driven over a station, relayed and weaker otherwise. */
function linkAt(def: SatDef, pos: EciVec3<number>, ms: number) {
  const { station, el } = bestStation(pos, gmstAt(ms))
  const n = noise(def.norad, ms) - 0.5
  const q = el > MIN_EL ? 82 + 16 * Math.sin(el) + n * 4 : 66 + n * 8
  return { value: clamp(q + (def.linkBias ?? 0)), station: el > MIN_EL ? station : null, el }
}

/**
 * Power and thermal from the sun/eclipse history over the last orbit.
 * Battery charges in sunlight and drains in eclipse with rates chosen so one orbit nets to zero;
 * temperature lags the sun exposure with a ~20 min time constant.
 */
const N = 64 // samples per orbit in the sunlight history

/** Lit fraction of a craft at a moment: 1 in full sun, 0 in umbra. */
function sunlitAt(id: string, t: number) {
  const p = eciAt(id, t)
  const sun = sunPos(jday(new Date(t))).rsun
  return p ? 1 - shadowFraction(sun, p.pos) : 1
}

function powerThermal(def: SatDef, ms: number) {
  const T = periodSec(def.altKm) * 1000
  const step = T / N
  const lit: number[] = []
  for (let i = 0; i <= N; i++) lit.push(sunlitAt(def.id, ms - T + i * step))
  return powerFromLit(def, lit, 0, ms, step)
}

/** Battery and temperature at `ms` from the N+1 lit samples of the orbit before it, starting at `lit[o]`. */
function powerFromLit(def: SatDef, all: number[], o: number, ms: number, step: number) {
  const lit = all.slice(o, o + N + 1)
  const sunN = lit.filter((v) => v >= 0.5).length
  const eclN = lit.length - sunN
  const swing = 14
  let battery = def.battery + (noise(def.norad + 7, ms, 600) - 0.5) * 2
  if (eclN > 1 && sunN > 1) {
    let exit = -1
    for (let i = N; i > 0; i--) {
      if (lit[i - 1] < 0.5 && lit[i] >= 0.5) {
        exit = i
        break
      }
    }
    if (exit > 0) {
      battery = def.battery - swing / 2
      for (let i = exit + 1; i <= N; i++) battery += lit[i] >= 0.5 ? swing / sunN : -swing / eclN
    }
  }

  const alpha = 1 - Math.exp(-step / (20 * 60e3))
  let ema = lit[0]
  for (const v of lit) ema += alpha * (v - ema)
  const [tEcl, tSun] = def.temp
  const tempC = tEcl + (tSun - tEcl) * ema + thermalFault(def, ms) + (noise(def.norad + 3, ms, 300) - 0.5) * 0.6

  return { battery: clamp(battery), sunlit: lit[N] >= 0.5, tempC }
}

/** The footprint's edge: ground that sees a craft at least this high above its horizon. */
export const FOOT_ELEV = (10 * Math.PI) / 180
/** Earth-central half-angle (rad) of a craft's footprint, at `r` Earth radii from the centre. */
export const footprintAngle = (r: number) => Math.acos(Math.cos(FOOT_ELEV) / r) - FOOT_ELEV

export const THERMAL_RANGE = { min: -20, max: 50, low: 0, high: 30 }

/**
 * The fault in the story: a craft with `tempOffset` loses its primary radiator loop.
 * The extra heat builds up from `onset` over `ramp`, so the drift is there to see in the
 * history when the dashboard opens; switching to radiator B bleeds it off with `relief`.
 */
const ANOMALY = { onset: EPOCH.getTime() - 50 * 60e3, ramp: 25 * 60e3, relief: 5 * 60e3, fix: 'radiator-b' }

function thermalFault(def: SatDef, ms: number) {
  if (!def.tempOffset) return 0
  const since = ms - ANOMALY.onset
  if (since <= 0) return 0
  const x = Math.min(1, since / ANOMALY.ramp)
  const fixedAt = effectSince(def.id, ANOMALY.fix, ms)
  const relief = fixedAt == null ? 1 : Math.exp(-(ms - fixedAt) / ANOMALY.relief)
  return def.tempOffset * x * x * (3 - 2 * x) * relief
}

export interface SatState {
  id: string
  status: Status
  latDeg: number
  lonDeg: number
  altitudeKm: number
  velocityKms: number
  signal: number
  contactStation: string | null
  battery: number
  sunlit: boolean
  tempC: number
}

export function stateAt(id: string, ms: number): SatState | null {
  const def = FLEET_BY_ID[id]
  const e = eciAt(id, ms)
  if (!e) return null
  const geo = eciToGeodetic(e.pos, gmstAt(ms))
  const link = linkAt(def, e.pos, ms)
  const pt = powerThermal(def, ms)
  const hot = pt.tempC > THERMAL_RANGE.high || pt.tempC < THERMAL_RANGE.low
  const status: Status =
    def.mode === 'standby' ? 'standby' : hot || pt.battery < 20 || link.value < 50 ? 'attention' : 'nominal'
  return {
    id,
    status,
    latDeg: geo.latitude * RAD2DEG,
    lonDeg: geo.longitude * RAD2DEG,
    altitudeKm: geo.height,
    velocityKms: Math.hypot(e.vel.x, e.vel.y, e.vel.z),
    signal: link.value,
    contactStation: link.station?.name ?? null,
    battery: pt.battery,
    sunlit: pt.sunlit,
    tempC: pt.tempC,
  }
}

export interface Series {
  t: number[]
  battery: number[]
  temp: number[]
  link: number[]
  sunlit: boolean[]
  /** Above a station's horizon */
  contact: boolean[]
  step: number
}

/**
 * Telemetry between `from` and `to`, past and forecast alike: the model is a function of time.
 * Samples sit on a grid of T/N, so one sunlight history serves every sample and each value
 * matches what `stateAt` gives for that moment.
 */
export function telemetrySeries(id: string, from: number, to: number): Series {
  const def = FLEET_BY_ID[id]
  const T = periodSec(def.altKm) * 1000
  const step = T / N
  const start = Math.floor(from / step) * step
  const count = Math.ceil((to - start) / step)
  const lit: number[] = []
  for (let i = 0; i <= count + N; i++) lit.push(sunlitAt(id, start - T + i * step))
  const out: Series = { t: [], battery: [], temp: [], link: [], sunlit: [], contact: [], step }
  for (let k = 0; k <= count; k++) {
    const ms = start + k * step
    const pt = powerFromLit(def, lit, k, ms, step)
    const e = eciAt(id, ms)
    out.t.push(ms)
    out.battery.push(pt.battery)
    out.temp.push(pt.tempC)
    out.sunlit.push(pt.sunlit)
    const l = e ? linkAt(def, e.pos, ms) : null
    out.link.push(l?.value ?? 0)
    out.contact.push(!!l?.station)
  }
  return out
}

/** Link quality over the last `minutes`, one sample a minute. */
export function linkHistory(id: string, ms: number, minutes = 60): number[] {
  const def = FLEET_BY_ID[id]
  const out: number[] = []
  for (let i = minutes; i >= 0; i--) {
    const t = ms - i * 60e3
    const e = eciAt(id, t)
    out.push(e ? linkAt(def, e.pos, t).value : 0)
  }
  return out
}

// ── Passes ────────────────────────────────────────────────────────────────────

export interface Pass {
  station: string
  aos: number
  los: number
  maxElDeg: number
}

/** Contact windows over any station between `from` and `to`, scanned at 30 s. */
export function passes(id: string, from: number, to: number, stepS = 30): Pass[] {
  const out: Pass[] = []
  const open = new Map<string, Pass>()
  for (let t = from; t <= to; t += stepS * 1000) {
    const e = eciAt(id, t)
    if (!e) continue
    const ecf = eciToEcf(e.pos, gmstAt(t))
    for (const { st, geo } of STATION_GEO) {
      const el = ecfToLookAngles(geo, ecf).elevation
      const cur = open.get(st.id)
      if (el > MIN_EL) {
        if (cur) cur.maxElDeg = Math.max(cur.maxElDeg, el * RAD2DEG)
        else open.set(st.id, { station: st.name, aos: t, los: t, maxElDeg: el * RAD2DEG })
      } else if (cur) {
        cur.los = t
        out.push(cur)
        open.delete(st.id)
      }
    }
  }
  for (const p of open.values()) out.push({ ...p, los: to })
  return out.sort((a, b) => a.aos - b.aos)
}

const passCache = new Map<string, { bucket: number; list: Pass[] }>()
const BUCKET = 20 * 60e3

/**
 * Passes covering −7…+8 h around `ms`, cached in 20-minute buckets. When time moves forward
 * by a little, only the new end of the window is scanned: the passes already found are kept
 * up to a moment no pass is open across, so at 1000× the fleet rolls its windows without
 * rescanning fifteen hours each.
 */
export function passesAround(id: string, ms: number): Pass[] {
  const bucket = Math.floor(ms / BUCKET) * BUCKET
  const hit = passCache.get(id)
  if (hit && hit.bucket === bucket) return hit.list
  const from = bucket - 7 * 3600e3
  const to = bucket + 8 * 3600e3
  let list: Pass[]
  if (hit && bucket > hit.bucket && bucket - hit.bucket <= 3 * 3600e3) {
    // back off from the old end until no known pass straddles the cut
    let cut = hit.bucket + 8 * 3600e3 - 60 * 60e3
    for (let moved = true; moved; ) {
      moved = false
      for (const p of hit.list)
        if (p.aos < cut && p.los > cut) {
          cut = p.aos
          moved = true
        }
    }
    const kept = hit.list.filter((p) => p.los <= cut && p.los >= from)
    list = [...kept, ...passes(id, cut, to)].sort((a, b) => a.aos - b.aos)
  } else list = passes(id, from, to)
  passCache.set(id, { bucket, list })
  return list
}

/**
 * Fill the pass cache for the whole fleet one craft per idle moment, so the first look at
 * Fleet or Coverage finds the windows ready instead of scanning eleven craft in one frame.
 */
export function warmPasses(at: () => number) {
  const idle = window.requestIdleCallback ?? ((f: () => void) => setTimeout(f, 50))
  let i = 0
  const next = () => {
    if (i >= FLEET.length) return
    passesAround(FLEET[i++].id, at())
    idle(next)
  }
  idle(next)
}

export function nextContact(id: string, ms: number) {
  const p = passesAround(id, ms).find((x) => x.los > ms)
  if (!p) return null
  return { station: p.station, aos: p.aos, los: p.los, active: p.aos <= ms }
}

/** One full revolution of ECI positions centred on `ms`, for drawing the orbit. */
export function orbitPath(id: string, ms: number, n = 240): EciVec3<number>[] {
  const T = periodMin(id) * 60e3
  const out: EciVec3<number>[] = []
  for (let i = 0; i <= n; i++) {
    const e = eciAt(id, ms - T / 2 + (i / n) * T)
    if (e) out.push(e.pos)
  }
  return out
}
