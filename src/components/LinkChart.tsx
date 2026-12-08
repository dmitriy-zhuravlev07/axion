import { useLayoutEffect, useMemo, useRef } from 'react'
import gsap from 'gsap'
import s from './LinkChart.module.css'

const COLS = 36
const ROWS = 8
const CELL = 6
const GAP = 2.5
const W = COLS * CELL + (COLS - 1) * GAP
const H = ROWS * CELL + (ROWS - 1) * GAP
const MIN = 40 // value at the bottom of the matrix, so normal variation stays readable
const THRESHOLD = 60
const STEP = (100 - MIN) / ROWS
const FLOOR_ROWS = Math.floor((THRESHOLD - MIN) / STEP) // rows that sit entirely below the threshold

const cx = (c: number) => c * (CELL + GAP)
const cy = (r: number) => H - CELL - r * (CELL + GAP) // row 0 at the bottom

/**
 * Link quality over the last hour as a dot matrix: one column per ~1.7 min, filled to the value.
 * Columns brighten towards their top; the newest column is the live one.
 * Cells below the threshold are faintly warm, and a column that dips under it turns amber.
 */
export function LinkChart({ data, id }: { data: number[]; id: string }) {
  const root = useRef<SVGSVGElement>(null)
  const first = useRef(true)

  const cols = useMemo(
    () =>
      Array.from({ length: COLS }, (_, c) => {
        const v = data[Math.round((c * (data.length - 1)) / (COLS - 1))] ?? 0
        const level = Math.max(1, Math.min(ROWS, Math.round((v - MIN) / STEP)))
        return { v, level, low: v < THRESHOLD }
      }),
    [data],
  )

  useLayoutEffect(() => {
    if (!root.current) return
    const cells = root.current.querySelectorAll('[data-on]')
    const tw = gsap.from(cells, {
      opacity: 0,
      duration: 0.3,
      ease: 'power1.out',
      delay: first.current ? 1 : 0,
      // sweep left to right, each column filling bottom-up
      stagger: (_i, el: Element) => Number(el.getAttribute('data-c')) * 0.018 + Number(el.getAttribute('data-r')) * 0.035,
    })
    first.current = false
    return () => {
      tw.revert()
    }
  }, [id])

  const live = cols.length - 1
  return (
    <div className={s.wrap}>
      <svg ref={root} viewBox={`0 0 ${W} ${H}`} className={s.svg} aria-label="Link quality, last 60 minutes">
        <defs>
          <filter id="lq-glow" x="-1" y="-0.2" width="3" height="1.4">
            <feGaussianBlur stdDeviation="2.2" />
          </filter>
        </defs>

        {/* glow under the live column */}
        <rect
          x={cx(live) - 1}
          y={cy(cols[live].level - 1) - 1}
          width={CELL + 2}
          height={H - cy(cols[live].level - 1) + 1}
          className={cols[live].low ? s.glowWarn : s.glow}
          filter="url(#lq-glow)"
        />

        {cols.map(({ level, low }, c) =>
          Array.from({ length: ROWS }, (_, r) => {
            const on = r < level
            if (!on) return <rect key={`${c}-${r}`} x={cx(c)} y={cy(r)} width={CELL} height={CELL} rx="1" className={r < FLOOR_ROWS ? s.offFloor : s.off} />
            const isLive = c === live
            // brighter towards the top of each column
            const k = (r + 1) / level
            const opacity = isLive ? 1 : 0.2 + 0.68 * k * k
            return (
              <rect
                key={`${c}-${r}`}
                data-on=""
                data-c={c}
                data-r={r}
                x={cx(c)}
                y={cy(r)}
                width={CELL}
                height={CELL}
                rx="1"
                className={low ? s.onWarn : s.on}
                style={{ opacity }}
              />
            )
          }),
        )}
      </svg>
      <div className={`mono ${s.xLabels}`} aria-hidden>
        <span>−60 min</span>
        <span>−30</span>
        <span>now</span>
      </div>
    </div>
  )
}
