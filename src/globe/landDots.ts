import { geoEquirectangular, geoPath } from 'd3-geo'
import { feature } from 'topojson-client'
import type { Topology, GeometryCollection } from 'topojson-specification'
import landTopo from 'world-atlas/land-110m.json'

const DEG = Math.PI / 180

/** lat/lon in degrees → point on a sphere of radius r (three.js axes, +Y north). */
export function latLonToVec(lat: number, lon: number, r = 1): [number, number, number] {
  const la = lat * DEG
  const lo = lon * DEG
  return [r * Math.cos(la) * Math.cos(lo), r * Math.sin(la), -r * Math.cos(la) * Math.sin(lo)]
}

let maskCache: Uint8ClampedArray | null = null
const MW = 2048
const MH = 1024

/** Land polygons rasterised once to an equirectangular mask. */
function landMask(): Uint8ClampedArray {
  if (maskCache) return maskCache
  const canvas = document.createElement('canvas')
  canvas.width = MW
  canvas.height = MH
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!
  const topo = landTopo as unknown as Topology<{ land: GeometryCollection }>
  const land = feature(topo, topo.objects.land)
  const projection = geoEquirectangular()
    .scale(MW / (2 * Math.PI))
    .translate([MW / 2, MH / 2])
  ctx.fillStyle = '#fff'
  ctx.beginPath()
  geoPath(projection, ctx)(land)
  ctx.fill()
  maskCache = ctx.getImageData(0, 0, MW, MH).data
  return maskCache
}

export function isLand(lat: number, lon: number): boolean {
  const px = Math.min(MW - 1, Math.max(0, Math.floor(((lon + 180) / 360) * MW)))
  const py = Math.min(MH - 1, Math.max(0, Math.floor(((90 - lat) / 180) * MH)))
  return landMask()[(py * MW + px) * 4] > 127
}

/**
 * Land as a field of dots on the globe: an even lat-row grid (fewer points towards the poles),
 * keeping the points that fall on land.
 */
export function buildLandDots(stepDeg = 0.8, radius = 1.002): Float32Array {
  const out: number[] = []
  for (let lat = -84; lat <= 84; lat += stepDeg) {
    const perRow = Math.max(1, Math.round((360 / stepDeg) * Math.cos(lat * DEG)))
    const offset = (Math.abs(Math.round(lat / stepDeg)) % 2) * 0.5
    for (let i = 0; i < perRow; i++) {
      const lon = -180 + ((i + offset) / perRow) * 360
      if (isLand(lat, lon)) out.push(...latLonToVec(lat, lon, radius))
    }
  }
  return new Float32Array(out)
}
