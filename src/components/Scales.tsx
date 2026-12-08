import s from './Scales.module.css'

/**
 * Battery-style tick scale: the fill reads at a glance, the ticks give it an instrument feel.
 * While charging, a light runs along the fill towards the next tick, which breathes in the accent.
 */
export function TickScale({ value, ticks = 32, charging = false }: { value: number; ticks?: number; charging?: boolean }) {
  const lit = Math.max(1, Math.round((value / 100) * ticks))
  const next = Math.min(lit, ticks - 1)
  return (
    <div className={`${s.ticks} ${charging ? s.charging : ''}`} role="meter" aria-valuenow={value} aria-valuemin={0} aria-valuemax={100}>
      {Array.from({ length: ticks }, (_, i) => {
        const cls = charging && i === next ? s.next : i < lit ? s.on : s.off
        // the running light reaches the fill edge at the same moment for any fill level
        // and the next tick peaks just after the light arrives
        const style = !charging ? undefined : i < lit ? { animationDelay: `${(i - lit) * 0.045}s` } : i === next ? { animationDelay: '-0.75s' } : undefined
        return <span key={i} className={cls} style={style} data-tick />
      })}
    </div>
  )
}

/**
 * Value on a tick range. Ticks inside the nominal band are brighter, so the safe zone is
 * visible before any number is read. Out of range, the stretch from the band edge up to
 * the marker turns amber: it shows how far past nominal the value has gone.
 */
export function RangeScale({ value, min, max, low, high, unit, ticks = 32 }: { value: number; min: number; max: number; low: number; high: number; unit: string; ticks?: number }) {
  const pct = (v: number) => ((v - min) / (max - min)) * 100
  const out = value < low || value > high
  return (
    <div className={s.range}>
      <div className={s.ticks}>
        {Array.from({ length: ticks }, (_, i) => {
          const v = min + ((i + 0.5) / ticks) * (max - min)
          const over = (value > high && v > high && v <= value) || (value < low && v < low && v >= value)
          const inBand = v >= low && v <= high
          // Out of range the whole reference turns amber: dim for the band, strong for the excess.
          const cls = over ? s.over : inBand ? (out ? s.bandWarn : s.band) : s.off
          return <span key={i} className={cls} />
        })}
        <span className={`${s.marker} ${out ? s.markerWarn : ''}`} style={{ left: `${pct(value)}%` }} data-marker />
      </div>
      <div className={`mono ${s.rangeLabels}`}>
        <span className={s.edgeStart}>
          {min}
          {unit}
        </span>
        <span style={{ left: `${pct(low)}%` }}>
          {low}
          {unit}
        </span>
        <span style={{ left: `${pct(high)}%` }}>
          {high}
          {unit}
        </span>
        <span className={s.edgeEnd}>
          {max}
          {unit}
        </span>
      </div>
    </div>
  )
}
