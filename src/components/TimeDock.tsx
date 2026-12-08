import { useRef } from 'react'
import { goLive, isLive, seek, useSimNow, clock } from '../sim/clock'
import { passesAround } from '../sim/model'
import { SPEEDS, useSim } from '../sim/store'
import { hhmm, hhmmss } from '../lib/format'
import { Icon } from './Icon'
import s from './TimeDock.module.css'

const HALF_H = 6 // strip covers −6 h … +6 h around simulated now
const SPAN = HALF_H * 2 * 3600e3

/**
 * Strip of the selected spacecraft's contact windows. Drag to scrub, click to jump.
 * Hour marks sit on real hours and slide with time, so a drag reads as movement; the centre
 * is the simulated moment, and when it leaves real time a marker shows where real time is.
 */
function Timeline({ t, live }: { t: number; live: boolean }) {
  const selectedId = useSim((st) => st.selectedId)
  const track = useRef<HTMLDivElement>(null)
  const drag = useRef<{ x: number; t: number; moved: boolean } | null>(null)
  const from = t - SPAN / 2
  const pos = (ms: number) => ((ms - from) / SPAN) * 100
  const at = (ms: number) => `${pos(ms)}%`
  const windows = passesAround(selectedId, t).filter((p) => p.los > from && p.aos < from + SPAN)

  const marks: number[] = []
  for (let k = Math.ceil(from / 3600e3) * 3600e3; k <= from + SPAN; k += 3600e3) marks.push(k)
  const major = (k: number) => new Date(k).getUTCHours() % 3 === 0
  const real = Date.now()
  const realPos = pos(real)
  const realOn = !live && realPos >= 0 && realPos <= 100
  // labels give way to the centre label and to the real-time label
  const free = (p: number) =>
    Math.abs(p - 50) > 14 &&
    p > 7 &&
    p < 93 &&
    (live || (realOn ? Math.abs(p - realPos) > 12 : realPos < 0 ? p > 20 : p < 80))

  const down = (e: React.PointerEvent) => {
    drag.current = { x: e.clientX, t: clock.t, moved: false }
    track.current?.setPointerCapture(e.pointerId)
  }
  const move = (e: React.PointerEvent) => {
    const d = drag.current
    if (!d || !track.current) return
    const dx = e.clientX - d.x
    if (Math.abs(dx) > 3) d.moved = true
    if (d.moved) seek(d.t - (dx / track.current.clientWidth) * SPAN)
  }
  const up = (e: React.PointerEvent) => {
    const d = drag.current
    drag.current = null
    if (!d || d.moved || !track.current) return
    const r = track.current.getBoundingClientRect()
    seek(d.t + ((e.clientX - r.left) / r.width - 0.5) * SPAN)
  }

  return (
    <div className={s.timeline}>
      <div ref={track} className={s.track} onPointerDown={down} onPointerMove={move} onPointerUp={up} title="Drag to scrub, click to jump">
        <span className={s.past} />
        {marks.map((k) => (
          <span key={k} className={`${s.mark} ${major(k) ? s.markMajor : ''}`} style={{ left: at(k) }} />
        ))}
        {windows.map((p) => (
          <span
            key={p.station + p.aos}
            className={`${s.pass} ${p.los < t ? s.passPast : ''}`}
            style={{ left: at(Math.max(p.aos, from)), width: `${((Math.min(p.los, from + SPAN) - Math.max(p.aos, from)) / SPAN) * 100}%` }}
            title={`${p.station} · ${hhmm(p.aos)}–${hhmm(p.los)} · max ${Math.round(p.maxElDeg)}°`}
          />
        ))}
        {realOn && <span className={s.real} style={{ left: at(real) }} title="Real time" />}
        <span className={s.now} />
      </div>
      <div className={`mono ${s.hours}`}>
        {marks.filter((k) => major(k) && free(pos(k))).map((k) => (
          <span key={k} style={{ left: at(k) }}>
            {hhmm(k)}
          </span>
        ))}
        <span className={`${s.nowLabel} ${live ? '' : s.cursorLabel}`} style={{ left: '50%' }}>
          {live ? 'Now' : hhmm(t)}
        </span>
        {!live &&
          (realOn ? (
            Math.abs(realPos - 50) > 14 && (
              <span className={s.realLabel} style={{ left: at(real) }}>
                Live
              </span>
            )
          ) : (
            <span className={`${s.realLabel} ${realPos < 0 ? s.start : s.end}`}>{realPos < 0 ? '‹ Live' : 'Live ›'}</span>
          ))}
      </div>
    </div>
  )
}

export function TimeDock() {
  const playing = useSim((st) => st.playing)
  const speedIx = useSim((st) => st.speedIx)
  const togglePlay = useSim((st) => st.togglePlay)
  const setSpeedIx = useSim((st) => st.setSpeedIx)
  const t = useSimNow(8)
  const live = isLive()

  return (
    <div className={`panel ${s.dock}`} data-anim="dock" data-dock>
      <div className={s.controls}>
        <button className={s.play} onClick={togglePlay} aria-label={playing ? 'Pause' : 'Play'}>
          <Icon name={playing ? 'pause' : 'play'} size={15} />
        </button>
        <div className={s.speed} role="group" aria-label="Simulation speed">
          <button aria-label="Slower" disabled={speedIx === 0} onClick={() => setSpeedIx(speedIx - 1)}>
            <Icon name="minus" size={14} />
          </button>
          <span className={s.speedValue}>
            <span className="mono">{SPEEDS[speedIx]}×</span>
            <span className={s.speedCaption}>speed</span>
          </span>
          <button aria-label="Faster" disabled={speedIx === SPEEDS.length - 1} onClick={() => setSpeedIx(speedIx + 1)}>
            <Icon name="plus" size={14} />
          </button>
        </div>
      </div>

      <span className={s.vline} />
      <Timeline t={t} live={live} />
      <span className={s.vline} />

      <button className={`${s.live} ${live ? s.isLive : ''}`} onClick={goLive} title={live ? 'Showing real time' : 'Return to real time'}>
        <span className={s.liveDot} />
        <span className={s.liveWord}>{live ? 'Live' : 'Go live'}</span>
        <span className="mono">{hhmmss(t)}</span>
        <span className={s.zone}>UTC</span>
      </button>
    </div>
  )
}
