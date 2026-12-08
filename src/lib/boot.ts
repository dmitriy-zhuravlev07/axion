/**
 * The boot screen lives in index.html so it shows before any script runs; the app calls
 * `bootDone` once the first globe frame is drawn (or the map is up, without WebGL) and the
 * screen dissolves into the entrance animation.
 */
let done = false
const listeners: (() => void)[] = []

export function bootDone() {
  if (done) return
  done = true
  const el = document.getElementById('boot')
  if (el) {
    el.classList.add('out')
    setTimeout(() => el.remove(), 700)
  }
  listeners.splice(0).forEach((f) => f())
}

/** Run `f` once boot is over: now, if it already is. Returns a way to cancel. */
export function onBoot(f: () => void) {
  if (done) f()
  else listeners.push(f)
  return () => {
    const i = listeners.indexOf(f)
    if (i >= 0) listeners.splice(i, 1)
  }
}

/** Whether this browser can draw the globe at all; without it the app opens on the map. */
export const webglOK = (() => {
  // ?nogl opens the app as a browser without WebGL would see it
  if (new URLSearchParams(location.search).has('nogl')) return false
  try {
    const c = document.createElement('canvas')
    const ctx = c.getContext('webgl2') || c.getContext('webgl')
    // hand the probe context straight back: browsers allow only a few at once
    ctx?.getExtension('WEBGL_lose_context')?.loseContext()
    return !!ctx
  } catch {
    return false
  }
})()
