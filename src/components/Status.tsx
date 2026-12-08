import { useEffect, useRef, useState } from 'react'
import type { Status } from '../data/fleet'
import { STATUS_LABEL } from '../data/fleet'
import s from './Status.module.css'

/** A craft's state. When it changes while on screen, a ring goes out once so the eye catches it. */
export function StatusDot({ status }: { status: Status }) {
  const prev = useRef(status)
  const [changes, setChanges] = useState(0)
  useEffect(() => {
    if (prev.current === status) return
    prev.current = status
    setChanges((n) => n + 1)
  }, [status])
  return <span key={changes} className={`${s.dot} ${s[status]} ${changes ? s.changed : ''}`} role="img" aria-label={STATUS_LABEL[status]} />
}

export function StatusPill({ status }: { status: Status }) {
  return (
    <span className={`${s.pill} ${s[status]}`}>
      <span className={s.pillDot} />
      {STATUS_LABEL[status]}
    </span>
  )
}

/** Four rising bars, filled to the link quality. */
export function SignalBars({ value }: { value: number }) {
  const lit = Math.round((value / 100) * 4)
  return (
    <span className={s.bars} role="img" aria-label={`Signal ${Math.round(value)}%`}>
      {[0, 1, 2, 3].map((i) => (
        <span key={i} style={{ height: 4 + i * 2.5 }} className={i < lit ? s.barOn : s.bar} />
      ))}
    </span>
  )
}
