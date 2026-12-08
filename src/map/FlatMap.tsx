import { useEffect, useRef } from 'react'
import gsap from 'gsap'
import { FLEET, type Status } from '../data/fleet'
import { STATIONS } from '../data/stations'
import { isLand } from '../globe/landDots'
import { Icon } from '../components/Icon'
import { clock } from '../sim/clock'
import { RE, eciAt, footprintAngle, gmstAt, periodMin, sunDir } from '../sim/model'
import { markerPhase } from '../globe/markers'
import { useSim } from '../sim/store'
import s from './FlatMap.module.css'
import { frame } from '../lib/frame'
import { PHONE_MAX } from '../lib/media'

const DEG = Math.PI / 180
const ACCENT = '221, 245, 232'
const WARN = '240, 163, 94'
const WHITE = '235, 240, 242'

// The clear area between the panels, top bar/alert and time dock (matches the App grid).
const SAFE = { side: 376, top: 152, bottom: 104 }
/** On a phone nothing sits on the map's sides; only the globe/map switch above it */
const SAFE_PHONE = { side: 8, top: 52, bottom: 8 }
const MAX_ZOOM = 4

type LL = [lon: number, lat: number] // degrees

const wrap180 = (lon: number) => ((((lon + 180) % 360) + 360) % 360) - 180

/** Sub-satellite point (and orbit radius in Earth radii) at a moment. */
function subPoint(id: string, ms: number): { ll: LL; r: number } | null {
  const e = eciAt(id, ms)
  if (!e) return null
  const { x, y, z } = e.pos
  return { ll: [wrap180((Math.atan2(y, x) - gmstAt(ms)) / DEG), Math.atan2(z, Math.hypot(x, y)) / DEG], r: Math.hypot(x, y, z) / RE }
}

/** Ring of points at angular distance d (rad) around a centre, longitudes unwrapped. */
function circle([lon0, lat0]: LL, d: number, n = 96): { pts: LL[]; pole: number } {
  const f1 = lat0 * DEG
  const l1 = lon0 * DEG
  const pts: LL[] = []
  let prev = lon0
  for (let i = 0; i <= n; i++) {
    const th = (i / n) * Math.PI * 2
    const f2 = Math.asin(Math.sin(f1) * Math.cos(d) + Math.cos(f1) * Math.sin(d) * Math.cos(th))
    let lon = (l1 + Math.atan2(Math.sin(th) * Math.sin(d) * Math.cos(f1), Math.cos(d) - Math.sin(f1) * Math.sin(f2))) / DEG
    while (lon - prev > 180) lon -= 360
    while (lon - prev < -180) lon += 360
    prev = lon
    pts.push([lon, f2 / DEG])
  }
  // A cap containing a pole wraps all the way round: it closes along the pole instead.
  return { pts, pole: f1 + d > Math.PI / 2 ? 1 : f1 - d < -Math.PI / 2 ? -1 : 0 }
}

/** Land dots on an even grid, one set per density; picked so on-screen spacing stays ~6 px. */
const STEPS = [2, 1.4, 1, 0.7, 0.5, 0.35]
const dotCache = new Map<number, Float32Array>()
function landGrid(step: number): Float32Array {
  const hit = dotCache.get(step)
  if (hit) return hit
  const out: number[] = []
  for (let lat = 84; lat >= -84; lat -= step) {
    const off = (Math.abs(Math.round(lat / step)) % 2) * 0.5
    for (let lon = -180 + step * off; lon < 180; lon += step) if (isLand(lat, lon)) out.push(lon, lat, Math.sin(lat * DEG), Math.cos(lat * DEG))
  }
  const arr = new Float32Array(out)
  dotCache.set(step, arr)
  return arr
}

// Day/night shading in a few steps, from night to day.
const SHADES = [
  { rgb: '110, 122, 130', a: 0.36 },
  { rgb: '140, 152, 158', a: 0.46 },
  { rgb: '180, 192, 194', a: 0.58 },
  { rgb: '210, 222, 220', a: 0.72 },
  { rgb: '228, 238, 235', a: 0.82 },
]

interface View {
  lon: number
  lat: number
  z: number // px per degree
  z0: number // zoom that fits the safe area
}

/**
 * Equirectangular map across the whole background, dissolving under the panels.
 * Drag to pan (endless in longitude), wheel to zoom at the pointer; selecting a craft brings it into view.
 */
export function FlatMap({ statuses, contactStation, active }: { statuses: Record<string, Status>; contactStation: string | null; active: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const props = useRef({ statuses, contactStation })
  props.current = { statuses, contactStation }
  const hover = useRef(-1)
  const screen = useRef<[number, number][]>([])
  const view = useRef<View>({ lon: 0, lat: 10, z: 4, z0: 4 })
  const size = useRef({ w: 0, h: 0, dpr: 1 })
  const dragged = useRef(false)
  const zoomTo = useRef(0)
  const select = useSim((st) => st.select)
  // a phone's Overview: the map fills the screen and keeps its subject in the clear part
  const safe = () => (frame.active ? { side: SAFE_PHONE.side, top: frame.top + SAFE_PHONE.top, bottom: frame.bottom + SAFE_PHONE.bottom } : size.current.w > 0 && size.current.w <= PHONE_MAX ? SAFE_PHONE : SAFE)

  const safeCentre = () => {
    const { w, h } = size.current
    return { cx: w / 2, cy: (safe().top + h - safe().bottom) / 2 }
  }
  const clampLat = (lat: number, z: number) => {
    const half = (size.current.h - safe().top - safe().bottom) / 2 / z
    const lo = -80 + half
    const hi = 84 - half
    return lo > hi ? 8 : Math.min(hi, Math.max(lo, lat))
  }

  /** Bring a craft into the clear area if it isn't there already (or always, when asked). */
  const focus = (id: string, force = false) => {
    const p = subPoint(id, clock.t)
    if (!p) return
    const v = view.current
    const { w, h } = size.current
    const { cx, cy } = safeCentre()
    const dl = wrap180(p.ll[0] - v.lon)
    const x = cx + dl * v.z
    const y = cy - (p.ll[1] - v.lat) * v.z
    const inside = x > safe().side + 40 && x < w - safe().side - 40 && y > safe().top + 30 && y < h - safe().bottom - 30
    if (inside && !force) return
    gsap.to(v, { lon: v.lon + dl, lat: clampLat(p.ll[1], v.z), duration: 1.2, ease: 'power3.inOut', overwrite: 'auto' })
  }

  /** Zoom by a factor, keeping the point under (mx, my) where it is. */
  const zoomAt = (mx: number, my: number, k: number) => {
    const v = view.current
    // repeated clicks build on the zoom still being reached, not the one passing by
    const from = gsap.isTweening(v) && zoomTo.current ? zoomTo.current : v.z
    const z = Math.min(v.z0 * MAX_ZOOM, Math.max(v.z0, from * k))
    zoomTo.current = z
    const { cx, cy } = safeCentre()
    const lonP = v.lon + (mx - cx) / v.z
    const latP = v.lat - (my - cy) / v.z
    gsap.to(v, { z, lon: lonP - (mx - cx) / z, lat: clampLat(latP + (my - cy) / z, z), duration: 0.45, ease: 'power2.out', overwrite: 'auto', onComplete: () => void (zoomTo.current = 0) })
  }

  // Size the canvas to the stage; the fitting zoom shows ~140° of latitude in the clear area.
  useEffect(() => {
    const cv = canvas.current!
    const fit = () => {
      const r = cv.getBoundingClientRect()
      const dpr = Math.min(2, window.devicePixelRatio || 1)
      size.current = { w: r.width, h: r.height, dpr }
      cv.width = Math.round(r.width * dpr)
      cv.height = Math.round(r.height * dpr)
      const v = view.current
      const z0 = Math.max((r.height - safe().top - safe().bottom) / 140, (r.width - 2 * safe().side) / 200)
      v.z = (v.z / v.z0) * z0
      v.z0 = z0
      v.lat = clampLat(v.lat, v.z)
    }
    fit()
    const ro = new ResizeObserver(fit)
    ro.observe(cv)
    // start on the selected craft
    const p = subPoint(useSim.getState().selectedId, clock.t)
    if (p) {
      view.current.lon = p.ll[0]
      view.current.lat = clampLat(p.ll[1] * 0.5 + 10, view.current.z)
    }
    const unsub = useSim.subscribe((st, prev) => {
      if (st.selectedId !== prev.selectedId) focus(st.selectedId)
    })
    return () => {
      ro.disconnect()
      unsub()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Drag to pan with a little inertia, wheel to zoom at the pointer.
  useEffect(() => {
    const cv = canvas.current!
    const v = view.current
    let drag = false
    let lx = 0
    let ly = 0
    let vx = 0
    let vy = 0
    let lt = 0
    let moved = 0
    const down = (e: PointerEvent) => {
      gsap.killTweensOf(v, 'lon,lat')
      drag = true
      moved = 0
      dragged.current = false
      lx = e.clientX
      ly = e.clientY
      vx = vy = 0
      lt = performance.now()
      cv.setPointerCapture(e.pointerId)
    }
    const move = (e: PointerEvent) => {
      if (!drag) return
      const dx = e.clientX - lx
      const dy = e.clientY - ly
      moved += Math.abs(dx) + Math.abs(dy)
      v.lon -= dx / v.z
      v.lat = clampLat(v.lat + dy / v.z, v.z)
      // velocity in px per 16 ms frame, whatever the event rate
      const t = performance.now()
      const k = 16 / Math.max(16, t - lt)
      vx = Math.max(-60, Math.min(60, dx * k))
      vy = Math.max(-60, Math.min(60, dy * k))
      lt = t
      lx = e.clientX
      ly = e.clientY
      if (moved > 4) {
        dragged.current = true
        cv.style.cursor = 'grabbing'
      }
    }
    const up = () => {
      if (!drag) return
      drag = false
      cv.style.cursor = ''
      // a throw only if the pointer was still moving when released
      if (dragged.current && performance.now() - lt < 80) gsap.to(v, { lon: v.lon - (vx * 8) / v.z, lat: clampLat(v.lat + (vy * 8) / v.z, v.z), duration: 0.8, ease: 'power3.out' })
    }
    const wheel = (e: WheelEvent) => {
      e.preventDefault()
      const r = cv.getBoundingClientRect()
      // a mouse notch (~100 px) zooms by the same 1.25 step as before; trackpads send many small
      // deltas and now zoom smoothly with the gesture instead of a full step per event
      const dy = e.deltaMode === 1 ? e.deltaY * 33 : e.deltaMode === 2 ? e.deltaY * r.height : e.deltaY
      if (!dy) return // a sideways swipe is not a zoom
      zoomAt(e.clientX - r.left, e.clientY - r.top, Math.min(1.25, Math.max(0.8, Math.exp(-dy * 0.00223))))
    }
    cv.addEventListener('pointerdown', down)
    cv.addEventListener('pointermove', move)
    cv.addEventListener('pointerup', up)
    cv.addEventListener('pointercancel', up)
    cv.addEventListener('wheel', wheel, { passive: false })
    return () => {
      cv.removeEventListener('pointerdown', down)
      cv.removeEventListener('pointermove', move)
      cv.removeEventListener('pointerup', up)
      cv.removeEventListener('pointercancel', up)
      cv.removeEventListener('wheel', wheel)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Drawing loop: runs only while the map is on screen.
  useEffect(() => {
    if (!active) return
    const cv = canvas.current!
    const ctx = cv.getContext('2d')!
    const tracks = new Map<string, { t0: number; pts: LL[] }>()
    let raf = 0

    const trackFor = (id: string, selected: boolean): LL[] => {
      const T = periodMin(id) * 60e3
      const n = selected ? 200 : 90
      const span = selected ? [-0.35, 1] : [0, 0.6]
      const key = id + (selected ? ':s' : '')
      const cached = tracks.get(key)
      if (cached && Math.abs(clock.t - cached.t0) < (T * (span[1] - span[0])) / n) return cached.pts
      const pts: LL[] = []
      for (let i = 0; i <= n; i++) {
        const sp = subPoint(id, clock.t + (span[0] + (i / n) * (span[1] - span[0])) * T)
        if (sp) pts.push(sp.ll)
      }
      tracks.set(key, { t0: clock.t, pts })
      return pts
    }

    const frame = (now: number) => {
      raf = requestAnimationFrame(frame)
      const { w, h, dpr } = size.current
      if (!w) return
      const v = view.current
      const { cx, cy } = safeCentre()
      const worldW = 360 * v.z
      // screen x of a longitude, in the copy of the world nearest the view
      const X = (lon: number) => cx + wrap180(lon - v.lon) * v.z
      const Xraw = (lon: number) => cx + (lon - v.lon) * v.z // unwrapped, for continuous paths
      const Y = (lat: number) => cy - (lat - v.lat) * v.z
      const { statuses, contactStation } = props.current
      const selectedId = useSim.getState().selectedId
      const time = now / 1000

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      ctx.clearRect(0, 0, w, h)

      // Graticule every 30°, the equator a touch stronger.
      ctx.lineWidth = 1
      const lonFrom = Math.floor((v.lon - cx / v.z) / 30) * 30
      for (let lon = lonFrom; Xraw(lon) < w; lon += 30) {
        const x = Math.round(Xraw(lon)) + 0.5
        ctx.strokeStyle = 'rgba(255,255,255,0.03)'
        ctx.beginPath()
        ctx.moveTo(x, Y(84))
        ctx.lineTo(x, Y(-84))
        ctx.stroke()
      }
      for (let lat = -60; lat <= 60; lat += 30) {
        const y = Math.round(Y(lat)) + 0.5
        ctx.strokeStyle = lat === 0 ? 'rgba(255,255,255,0.06)' : 'rgba(255,255,255,0.03)'
        ctx.beginPath()
        ctx.moveTo(0, y)
        ctx.lineTo(w, y)
        ctx.stroke()
      }

      // Land dots, shaded by the Sun's height: a soft terminator rather than a hard line.
      const sun = sunDir(clock.t)
      const sLat = Math.asin(sun.z)
      const sLon = wrap180((Math.atan2(sun.y, sun.x) - gmstAt(clock.t)) / DEG)
      const sinS = Math.sin(sLat)
      const cosS = Math.cos(sLat)
      const step = STEPS.find((st) => st * v.z <= 7.5) ?? STEPS[STEPS.length - 1]
      const grid = landGrid(step)
      const rad = Math.min(1.8, Math.max(0.8, step * v.z * 0.26))
      const paths = SHADES.map(() => new Path2D())
      const pad = 4
      for (let i = 0; i < grid.length; i += 4) {
        const y = Y(grid[i + 1])
        if (y < -pad || y > h + pad) continue
        let x = cx + wrap180(grid[i] - v.lon) * v.z
        if (x < -pad) x += worldW
        else if (x > w + pad) x -= worldW
        if (x < -pad || x > w + pad) continue
        const c = grid[i + 2] * sinS + grid[i + 3] * cosS * Math.cos((grid[i] - sLon) * DEG)
        const k = Math.min(SHADES.length - 1, Math.max(0, Math.floor(((c + 0.12) / 0.3) * SHADES.length)))
        paths[k].moveTo(x + rad, y)
        paths[k].arc(x, y, rad, 0, Math.PI * 2)
      }
      SHADES.forEach((sh, k) => {
        ctx.fillStyle = `rgba(${sh.rgb}, ${sh.a})`
        ctx.fill(paths[k])
      })

      // Coordinates along the edges of the clear area.
      ctx.font = '10px "Geist Mono Variable", ui-monospace, monospace'
      ctx.fillStyle = 'rgba(86, 94, 103, 0.9)'
      for (let lat = -60; lat <= 60; lat += 30) {
        const y = Y(lat)
        if (y < safe().top + 12 || y > h - safe().bottom - 4) continue
        ctx.fillText(lat === 0 ? '0°' : `${Math.abs(lat)}°${lat > 0 ? 'N' : 'S'}`, safe().side + 8, y - 4)
      }
      for (let lon = lonFrom; Xraw(lon) < w; lon += 30) {
        const x = Xraw(lon)
        if (x < safe().side + 30 || x > w - safe().side - 30) continue
        const L = wrap180(lon)
        ctx.fillText(L === 0 || L === -180 ? `${Math.abs(L)}°` : `${Math.abs(L)}°${L < 0 ? 'W' : 'E'}`, x + 4, h - safe().bottom - 6)
      }

      const polyline = (pts: LL[], dx: number, from = 0, to = pts.length) => {
        ctx.beginPath()
        let px = 0
        for (let i = from; i < to; i++) {
          const [lon, lat] = pts[i]
          let x: number
          if (i === from) {
            x = X(lon) + dx
            ctx.moveTo(x, Y(lat))
          } else {
            // keep paths continuous across the date line
            x = Xraw(lon) + dx
            while (x - px > worldW / 2) x -= worldW
            while (x - px < -worldW / 2) x += worldW
            ctx.lineTo(x, Y(lat))
          }
          px = x
        }
        ctx.stroke()
      }
      const copies = [-worldW, 0, worldW]

      // Ground tracks: the rest of the fleet faint and short, the selected one long with its past as a trail.
      ctx.lineWidth = 1
      ctx.setLineDash([1.5, 4])
      ctx.strokeStyle = `rgba(${WHITE}, 0.16)`
      for (const d of FLEET) if (d.id !== selectedId) for (const dx of copies) polyline(trackFor(d.id, false), dx)
      const selRgb = statuses[selectedId] === 'attention' ? WARN : ACCENT
      const st = trackFor(selectedId, true)
      const split = Math.round((0.35 / 1.35) * (st.length - 1))
      ctx.strokeStyle = `rgba(${selRgb}, 0.55)`
      for (const dx of copies) polyline(st, dx, split)
      ctx.setLineDash([])
      ctx.lineWidth = 1.25
      for (let k = 0; k < 6; k++) {
        const a = Math.floor((k / 6) * split)
        const b = Math.min(Math.floor(((k + 1) / 6) * split) + 1, split + 1)
        ctx.strokeStyle = `rgba(${selRgb}, ${(0.12 + 0.7 * ((k + 1) / 6) ** 2).toFixed(3)})`
        for (const dx of copies) polyline(st, dx, a, b)
      }
      ctx.lineWidth = 1

      const pos = FLEET.map((d) => subPoint(d.id, clock.t))
      const selIx = FLEET.findIndex((d) => d.id === selectedId)
      const sel = pos[selIx]

      // Footprint of the selected craft.
      if (sel) {
        const lam = footprintAngle(sel.r)
        const sx = X(sel.ll[0])
        const sy = Y(sel.ll[1])
        const capPath = (d: number, dx: number) => {
          const { pts, pole } = circle(sel.ll, d)
          ctx.beginPath()
          pts.forEach(([lon, lat], i) => {
            const x = sx + (lon - sel.ll[0]) * v.z + dx
            if (i) ctx.lineTo(x, Y(lat))
            else ctx.moveTo(x, Y(lat))
          })
          if (pole) {
            const edge = Y(pole * 90)
            ctx.lineTo(sx + (pts[pts.length - 1][0] - sel.ll[0]) * v.z + dx, edge)
            ctx.lineTo(sx + (pts[0][0] - sel.ll[0]) * v.z + dx, edge)
            ctx.closePath()
          }
        }
        const ping = (time / 3.4) % 1
        for (const dx of copies) {
          capPath(lam, dx)
          const g = ctx.createRadialGradient(sx + dx, sy, 0, sx + dx, sy, (lam / DEG) * v.z * 1.1)
          g.addColorStop(0, `rgba(${selRgb}, 0.02)`)
          g.addColorStop(1, `rgba(${selRgb}, 0.12)`)
          ctx.fillStyle = g
          ctx.fill()
          ctx.strokeStyle = `rgba(${selRgb}, 0.5)`
          ctx.stroke()
          capPath(lam * ping, dx)
          ctx.strokeStyle = `rgba(${selRgb}, ${(0.28 * (1 - ping)).toFixed(3)})`
          ctx.stroke()
        }
      }

      // Stations: small diamonds.
      ctx.fillStyle = `rgba(${WHITE}, 0.7)`
      for (const stn of STATIONS) {
        const x = X(stn.lonDeg)
        const y = Y(stn.latDeg)
        ctx.beginPath()
        ctx.moveTo(x, y - 3.5)
        ctx.lineTo(x + 3.5, y)
        ctx.lineTo(x, y + 3.5)
        ctx.lineTo(x - 3.5, y)
        ctx.closePath()
        ctx.fill()
      }

      // Contact link: dashes flowing from the craft down to the station.
      const stn = STATIONS.find((x) => x.name === contactStation)
      if (stn && sel) {
        const sx = X(stn.lonDeg)
        const px = sx + wrap180(sel.ll[0] - stn.lonDeg) * v.z
        ctx.setLineDash([5, 5])
        ctx.lineDashOffset = -time * 22
        ctx.strokeStyle = `rgba(${ACCENT}, 0.75)`
        ctx.beginPath()
        ctx.moveTo(px, Y(sel.ll[1]))
        ctx.lineTo(sx, Y(stn.latDeg))
        ctx.stroke()
        ctx.setLineDash([])
        ctx.lineDashOffset = 0
      }

      // Spacecraft: a dot inside an open arc; colour carries the state.
      screen.current = pos.map((p) => (p ? [X(p.ll[0]), Y(p.ll[1])] : [-99, -99]))
      FLEET.forEach((d, i) => {
        if (!pos[i]) return
        const [x, y] = screen.current[i]
        const status = statuses[d.id] ?? 'nominal'
        const phase = markerPhase(i)
        if (i === selIx) {
          const g = ctx.createRadialGradient(x, y, 0, x, y, 14)
          g.addColorStop(0, `rgba(${selRgb}, 0.35)`)
          g.addColorStop(1, `rgba(${selRgb}, 0)`)
          ctx.fillStyle = g
          ctx.fillRect(x - 14, y - 14, 28, 28)
          ctx.strokeStyle = `rgba(${selRgb}, 0.16)`
          ctx.beginPath()
          ctx.arc(x, y, 10, 0, Math.PI * 2)
          ctx.stroke()
          ctx.strokeStyle = `rgba(${selRgb}, 0.95)`
          ctx.lineWidth = 1.5
          ctx.beginPath()
          ctx.arc(x, y, 10, phase + time * 0.9, phase + time * 0.9 + Math.PI * 1.5)
          ctx.stroke()
          ctx.lineWidth = 1
          ctx.fillStyle = `rgb(${selRgb})`
          ctx.beginPath()
          ctx.arc(x, y, 2.6, 0, Math.PI * 2)
          ctx.fill()
          return
        }
        if (status === 'standby') {
          ctx.strokeStyle = 'rgba(150,155,160,0.8)'
          ctx.beginPath()
          ctx.arc(x, y, 2.6, 0, Math.PI * 2)
          ctx.stroke()
          return
        }
        const warn = status === 'attention'
        const rgb = warn ? WARN : WHITE
        if (warn) {
          const g = ctx.createRadialGradient(x, y, 0, x, y, 10)
          g.addColorStop(0, `rgba(${WARN}, 0.4)`)
          g.addColorStop(1, `rgba(${WARN}, 0)`)
          ctx.fillStyle = g
          ctx.fillRect(x - 10, y - 10, 20, 20)
        }
        ctx.strokeStyle = `rgba(${rgb}, ${warn ? 0.9 : i === hover.current ? 0.8 : 0.4})`
        ctx.beginPath()
        ctx.arc(x, y, 6.5, phase, phase + Math.PI * 1.5)
        ctx.stroke()
        ctx.fillStyle = `rgb(${rgb})`
        ctx.beginPath()
        ctx.arc(x, y, 2.2, 0, Math.PI * 2)
        ctx.fill()
      })

      // Labels: the selected craft always, any other while hovered.
      const label = (i: number, strong: boolean) => {
        const [x, y] = screen.current[i]
        const text = FLEET[i].name
        ctx.font = '500 12px "Geist Variable", system-ui, sans-serif'
        const tw = ctx.measureText(text).width
        const lx = x + 16
        const ly = y - 11
        ctx.fillStyle = strong ? 'rgba(14,17,21,0.78)' : 'rgba(14,17,21,0.62)'
        ctx.strokeStyle = 'rgba(255,255,255,0.08)'
        ctx.beginPath()
        ctx.roundRect(lx, ly, tw + 16, 22, 7)
        ctx.fill()
        ctx.stroke()
        ctx.fillStyle = strong ? '#e8ecef' : '#8a929b'
        ctx.textBaseline = 'middle'
        ctx.fillText(text, lx + 8, ly + 11.5)
        ctx.textBaseline = 'alphabetic'
      }
      if (hover.current >= 0 && hover.current !== selIx) label(hover.current, false)
      if (selIx >= 0) label(selIx, true)
    }
    raf = requestAnimationFrame(frame)
    return () => cancelAnimationFrame(raf)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active])

  // Hover and click: the nearest craft within reach of the pointer.
  const nearest = (e: React.PointerEvent | React.MouseEvent) => {
    const r = canvas.current!.getBoundingClientRect()
    const x = e.clientX - r.left
    const y = e.clientY - r.top
    let best = -1
    let bd = 14 * 14
    screen.current.forEach(([sx, sy], i) => {
      const d = (sx - x) ** 2 + (sy - y) ** 2
      if (d < bd) {
        bd = d
        best = i
      }
    })
    return best
  }

  const zoomBy = (k: number) => {
    const { cx, cy } = safeCentre()
    zoomAt(cx, cy, k)
  }

  return (
    <div className={s.area}>
      <canvas
        ref={canvas}
        className={s.canvas}
        onPointerMove={(e) => {
          if (e.buttons) return
          hover.current = nearest(e)
          e.currentTarget.style.cursor = hover.current >= 0 ? 'pointer' : ''
        }}
        onPointerLeave={() => (hover.current = -1)}
        onClick={(e) => {
          if (dragged.current) return // the end of a drag is not a click
          const i = nearest(e)
          if (i >= 0) select(FLEET[i].id)
        }}
      />
      <div className={s.controls}>
        <button onClick={() => zoomBy(1.4)} aria-label="Zoom in" title="Zoom in">
          <Icon name="plus" size={14} />
        </button>
        <button onClick={() => zoomBy(1 / 1.4)} aria-label="Zoom out" title="Zoom out">
          <Icon name="minus" size={14} />
        </button>
        <span className={s.sep} />
        <button onClick={() => focus(useSim.getState().selectedId, true)} aria-label="Centre on the selected spacecraft" title="Centre on the selected spacecraft">
          <svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="1.3" aria-hidden>
            <circle cx="7" cy="7" r="4" />
            <circle cx="7" cy="7" r="1" fill="currentColor" stroke="none" />
            <path d="M7 0.5v2M7 11.5v2M0.5 7h2M11.5 7h2" />
          </svg>
        </button>
      </div>
    </div>
  )
}
