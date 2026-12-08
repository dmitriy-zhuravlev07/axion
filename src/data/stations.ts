export interface Station {
  id: string
  name: string
  latDeg: number
  lonDeg: number
  altKm: number
}

/** Axion's ground network: real sites commonly used for polar and mid-latitude coverage. */
export const STATIONS: Station[] = [
  { id: 'svalbard', name: 'Svalbard', latDeg: 78.23, lonDeg: 15.39, altKm: 0.5 },
  { id: 'kiruna', name: 'Kiruna', latDeg: 67.86, lonDeg: 20.96, altKm: 0.4 },
  { id: 'fairbanks', name: 'Fairbanks', latDeg: 64.84, lonDeg: -147.72, altKm: 0.2 },
  { id: 'punta-arenas', name: 'Punta Arenas', latDeg: -53.16, lonDeg: -70.91, altKm: 0.05 },
  { id: 'hartebeesthoek', name: 'Hartebeesthoek', latDeg: -25.89, lonDeg: 27.69, altKm: 1.5 },
]

/** Minimum elevation for a usable link, degrees */
export const MIN_ELEVATION_DEG = 5
