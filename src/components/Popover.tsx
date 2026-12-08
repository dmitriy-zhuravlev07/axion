import { useEffect, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from 'react'
import { createPortal } from 'react-dom'
import gsap from 'gsap'
import { useSim } from '../sim/store'
import s from './Popover.module.css'

/**
 * A small glass window under its trigger. It is portalled to the body so its blur sees the
 * globe rather than the panel it hangs from, held inside the viewport, and closes on Esc, on
 * a click anywhere else, or when the trigger is pressed again.
 */
export function Popover({
  open,
  onClose,
  anchor,
  label,
  width = 360,
  children,
}: {
  open: boolean
  onClose: () => void
  anchor: RefObject<HTMLElement | null>
  label: string
  width?: number
  children: ReactNode
}) {
  const panel = useRef<HTMLDivElement>(null)
  // stays mounted through the closing fade
  const [shown, setShown] = useState(open)
  const [pos, setPos] = useState({ top: 0, right: 0, w: width })

  useLayoutEffect(() => {
    if (open) setShown(true)
  }, [open])

  // place under the trigger, right edges aligned, never past the viewport's margins
  useLayoutEffect(() => {
    if (!shown) return
    const place = () => {
      const r = anchor.current?.getBoundingClientRect()
      if (!r) return
      const margin = 12
      const w = Math.min(width, innerWidth - margin * 2)
      const right = Math.max(margin, Math.min(innerWidth - r.right, innerWidth - margin - w))
      setPos({ top: r.bottom + 10, right, w })
    }
    place()
    addEventListener('resize', place)
    return () => removeEventListener('resize', place)
  }, [shown, anchor, width])

  useLayoutEffect(() => {
    const el = panel.current
    if (!el) return
    if (open) {
      gsap.fromTo(el, { opacity: 0, y: -6, scale: 0.98 }, { opacity: 1, y: 0, scale: 1, duration: 0.28, ease: 'power3.out', overwrite: true })
      el.focus({ preventScroll: true })
    } else gsap.to(el, { opacity: 0, y: -4, duration: 0.16, ease: 'power2.in', overwrite: true, onComplete: () => setShown(false) })
  }, [open, shown])

  // the command palette (Ctrl K) takes over: a popover left open would sit on top of it
  const palette = useSim((st) => st.paletteOpen)
  useEffect(() => {
    if (open && palette) onClose()
  }, [open, palette, onClose])

  useEffect(() => {
    if (!open) return
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      e.stopPropagation()
      onClose()
      anchor.current?.focus()
    }
    const down = (e: PointerEvent) => {
      const t = e.target as Node
      if (panel.current?.contains(t) || anchor.current?.contains(t)) return
      onClose()
    }
    addEventListener('keydown', key, true)
    addEventListener('pointerdown', down, true)
    return () => {
      removeEventListener('keydown', key, true)
      removeEventListener('pointerdown', down, true)
    }
  }, [open, onClose, anchor])

  if (!shown) return null
  return createPortal(
    <div
      ref={panel}
      className={`panel ${s.pop}`}
      role="dialog"
      aria-label={label}
      tabIndex={-1}
      style={{ top: pos.top, right: pos.right, width: pos.w }}
    >
      {children}
    </div>,
    document.body,
  )
}
