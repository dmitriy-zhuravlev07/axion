import { useEffect, useState } from 'react'
import { SPEEDS, useSim } from './store'

/**
 * Simulated UTC time in ms, advanced by a single rAF loop and read directly by the 3D scene.
 * While `locked` it simply mirrors the wall clock, so live mode never drifts even when the
 * tab is throttled; pausing, changing speed or seeking unlocks it.
 */
export const clock = { t: Date.now(), locked: true }

/** A jump in progress: the clock travels there instead of teleporting, so every view moves with it. */
let glide: { from: number; to: number; start: number; dur: number } | null = null
const inOut = (x: number) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2)

let last = performance.now()
function loop(now: number) {
  const dt = Math.min(0.25, (now - last) / 1000)
  last = now
  const { playing, speedIx } = useSim.getState()
  if (glide) {
    const k = Math.min(1, (now - glide.start) / glide.dur)
    clock.t = glide.from + (glide.to - glide.from) * inOut(k)
    if (k >= 1) glide = null
  } else if (clock.locked) clock.t = Date.now()
  else if (playing) clock.t += dt * 1000 * SPEEDS[speedIx]
  requestAnimationFrame(loop)
}
requestAnimationFrame(loop)

useSim.subscribe((s, prev) => {
  if (s.speedIx !== prev.speedIx || s.playing !== prev.playing) clock.locked = false
})

/** True while the clock is travelling to a glide target. */
export function isGliding() {
  return glide != null
}

export function isLive() {
  return clock.locked
}

export function goLive() {
  glide = null
  useSim.setState({ playing: true, speedIx: 0 })
  clock.locked = true
  clock.t = Date.now()
}

export function seek(t: number) {
  glide = null
  clock.locked = false
  clock.t = t
}

/** Travel to `t`: longer jumps take a little longer, never more than about a second. */
export function glideTo(t: number) {
  clock.locked = false
  const hours = Math.abs(t - clock.t) / 3600e3
  glide = { from: clock.t, to: t, start: performance.now(), dur: 450 + Math.min(650, Math.sqrt(hours) * 300) }
}

/** Simulated time for React, sampled at `hz`: panels don't need 60 fps. */
export function useSimNow(hz = 4) {
  const [t, setT] = useState(clock.t)
  useEffect(() => {
    const id = setInterval(() => setT(clock.t), 1000 / hz)
    return () => clearInterval(id)
  }, [hz])
  return t
}
