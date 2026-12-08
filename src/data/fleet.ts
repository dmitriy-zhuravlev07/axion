export type SatClass = 'lumen' | 'vesper' | 'kestrel' | 'atlas'
export type Status = 'nominal' | 'attention' | 'standby'
export type Mode = 'tracking' | 'inspection' | 'relay' | 'standby'

/** Static description of a spacecraft: its orbit and the constants of its simple thermal/power model. */
export interface SatDef {
  id: string
  name: string
  cls: SatClass
  mode: Mode
  norad: number
  /** Circular orbit height above the equatorial radius, km */
  altKm: number
  inclDeg: number
  /** Right ascension of the ascending node, or 'sso' to place a 10:30 sun-synchronous plane */
  raanDeg: number | 'sso'
  /** Mean anomaly at epoch: spacing along the shared plane */
  maDeg: number
  /** Mid-level of the battery over an orbit, % */
  battery: number
  /** Equilibrium temperature in eclipse and in full sun, °C */
  temp: [number, number]
  /** Extra heat: models a fault (Kestrel-1's radiator B) */
  tempOffset?: number
  /** Antenna quality bias, % points */
  linkBias?: number
}

export const CLASS_LABEL: Record<SatClass, string> = {
  lumen: 'Comms relay',
  vesper: 'Earth observation',
  kestrel: 'Inspection',
  atlas: 'High relay',
}
export const CLASS_NAME: Record<SatClass, string> = {
  lumen: 'Lumen',
  vesper: 'Vesper',
  kestrel: 'Kestrel',
  atlas: 'Atlas',
}
export const CLASS_ORDER: SatClass[] = ['lumen', 'vesper', 'kestrel', 'atlas']

export const STATUS_LABEL: Record<Status, string> = {
  nominal: 'Nominal',
  attention: 'Attention',
  standby: 'Standby',
}

/** What an empty state filter says: states change under the filter as the fleet moves on. */
export const EMPTY_FILTER: Record<Status, { title: string; body: string }> = {
  nominal: { title: 'No spacecraft are nominal', body: 'Every craft is in another state at this moment.' },
  attention: { title: 'Nothing needs attention', body: 'Every craft is within limits at this moment.' },
  standby: { title: 'No spacecraft on standby', body: 'Every craft is active at this moment.' },
}

export const MODE_LABEL: Record<Mode, string> = {
  tracking: 'Tracking',
  inspection: 'Inspection',
  relay: 'Relay',
  standby: 'Standby',
}

const lumen = (n: number, ma: number, extra: Partial<SatDef> = {}): SatDef => ({
  id: `lumen-${n}`, name: `Lumen-${n}`, cls: 'lumen', mode: 'relay', norad: 90100 + n,
  altKm: 550, inclDeg: 53, raanDeg: 20, maDeg: ma, battery: 80, temp: [8, 22], ...extra,
})
const vesper = (n: number, ma: number): SatDef => ({
  id: `vesper-${n}`, name: `Vesper-${n}`, cls: 'vesper', mode: 'tracking', norad: 90200 + n,
  altKm: 597, inclDeg: 97.7, raanDeg: 'sso', maDeg: ma, battery: 78, temp: [6, 23],
})

export const FLEET: SatDef[] = [
  lumen(1, 0),
  lumen(2, 72),
  lumen(3, 144),
  lumen(4, 216, { mode: 'standby', battery: 93, temp: [4, 16] }),
  lumen(5, 288),
  vesper(1, 0),
  vesper(2, 120),
  vesper(3, 240),
  {
    id: 'kestrel-1', name: 'Kestrel-1', cls: 'kestrel', mode: 'inspection', norad: 90301,
    altKm: 510, inclDeg: 51.6, raanDeg: 120, maDeg: 0, battery: 64, temp: [20, 26], tempOffset: 12, linkBias: -3,
  },
  {
    id: 'kestrel-2', name: 'Kestrel-2', cls: 'kestrel', mode: 'inspection', norad: 90302,
    altKm: 510, inclDeg: 51.6, raanDeg: 120, maDeg: 5, battery: 76, temp: [9, 23],
  },
  {
    id: 'atlas', name: 'Atlas', cls: 'atlas', mode: 'relay', norad: 90401,
    altKm: 2010, inclDeg: 28.5, raanDeg: 290, maDeg: 40, battery: 90, temp: [10, 19],
  },
]

export const FLEET_BY_ID = Object.fromEntries(FLEET.map((d) => [d.id, d])) as Record<string, SatDef>
