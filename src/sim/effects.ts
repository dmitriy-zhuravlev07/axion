/**
 * Commands that change a craft's physics, keyed by the moment they complete on board.
 * The model reads this, so a command's effect shows up in telemetry from that moment on,
 * and scrubbing the clock back before it shows the craft as it was.
 */
export interface Effect {
  uid: string
  satId: string
  key: string
  at: number
}

export const effects = { list: [] as Effect[] }

export function addEffect(e: Effect) {
  effects.list.push(e)
}

export function removeEffect(uid: string) {
  effects.list = effects.list.filter((e) => e.uid !== uid)
}

/** When the earliest such command completed, if it has by `ms`. */
export function effectSince(satId: string, key: string, ms: number): number | null {
  let first: number | null = null
  for (const e of effects.list) if (e.satId === satId && e.key === key && e.at <= ms && (first == null || e.at < first)) first = e.at
  return first
}
