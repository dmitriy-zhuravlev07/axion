import { useEffect, useRef } from 'react'
import gsap from 'gsap'

/** Number that tweens to each new value. The first run waits for the entrance animation. */
export function CountUp({ value, decimals = 0, delay = 0.9 }: { value: number; decimals?: number; delay?: number }) {
  const ref = useRef<HTMLSpanElement>(null)
  const state = useRef({ v: 0 })
  const first = useRef(true)

  useEffect(() => {
    const t = gsap.to(state.current, {
      v: value,
      duration: first.current ? 1.4 : 0.45,
      delay: first.current ? delay : 0,
      ease: 'power2.out',
      onUpdate: () => {
        if (ref.current) ref.current.textContent = state.current.v.toFixed(decimals)
      },
    })
    first.current = false
    return () => {
      t.kill()
    }
  }, [value, decimals, delay])

  return <span ref={ref}>{(0).toFixed(decimals)}</span>
}
