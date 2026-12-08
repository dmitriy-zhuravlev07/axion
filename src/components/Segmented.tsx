import { useCallback, useEffect, useLayoutEffect, useRef, type ReactNode } from 'react'
import gsap from 'gsap'
import s from './Segmented.module.css'

interface Props<T extends string> {
  options: { value: T; label: ReactNode; disabled?: boolean; title?: string }[]
  value: T
  onChange: (v: T) => void
  variant?: 'default' | 'tabs'
  stretch?: boolean
  ariaLabel: string
}

/** Segmented control with a sliding indicator (GSAP) that follows the active option. */
export function Segmented<T extends string>({ options, value, onChange, variant = 'default', stretch, ariaLabel }: Props<T>) {
  const root = useRef<HTMLDivElement>(null)
  const ind = useRef<HTMLSpanElement>(null)

  const place = useCallback(
    (animate: boolean) => {
      const el = root.current?.querySelector<HTMLButtonElement>(`[data-value="${value}"]`)
      if (!el || !ind.current) return
      const to = { x: el.offsetLeft, width: el.offsetWidth }
      if (animate) gsap.to(ind.current, { ...to, duration: 0.5, ease: 'power3.out', overwrite: true })
      else gsap.set(ind.current, to)
    },
    [value],
  )

  const mounted = useRef(false)
  useLayoutEffect(() => {
    place(mounted.current)
    mounted.current = true
  }, [place])

  // Widths change once the web font arrives and on resize: re-measure without animating.
  useEffect(() => {
    document.fonts.ready.then(() => place(false))
    const ro = new ResizeObserver(() => place(false))
    if (root.current) ro.observe(root.current)
    return () => ro.disconnect()
  }, [place])

  return (
    <div
      ref={root}
      role="group"
      aria-label={ariaLabel}
      className={`${s.root} ${variant === 'tabs' ? s.tabs : ''} ${stretch ? s.stretch : ''}`}
    >
      <span ref={ind} className={s.ind} />
      {options.map((o) => (
        <button
          key={o.value}
          data-value={o.value}
          aria-pressed={o.value === value}
          className={s.opt}
          disabled={o.disabled}
          title={o.title}
          onClick={() => onChange(o.value)}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}
