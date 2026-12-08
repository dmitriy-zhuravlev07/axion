/** Shared formatting for times and durations. All times are UTC. */

export const hhmm = (ms: number) => new Date(ms).toISOString().slice(11, 16)
export const hhmmss = (ms: number) => new Date(ms).toISOString().slice(11, 19)

/** "in 12 min", "in 1 h 4 min" */
export const inText = (ms: number) => {
  if (ms < 60e3) return `in ${Math.max(1, Math.ceil(ms / 1000))} s`
  const m = Math.round(ms / 60e3)
  return m < 60 ? `in ${m} min` : `in ${Math.floor(m / 60)} h ${m % 60} min`
}

/** "12 min", "1 h 4 min" */
export const durText = (ms: number) => {
  const m = Math.max(1, Math.round(ms / 60e3))
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`
}

/** Short station codes for tight spaces such as schedule bars. */
export const STATION_CODE: Record<string, string> = {
  Svalbard: 'SVB',
  Kiruna: 'KIR',
  Fairbanks: 'FAI',
  'Punta Arenas': 'PUN',
  Hartebeesthoek: 'HBK',
}
