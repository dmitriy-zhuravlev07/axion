import { useLayoutEffect, useRef, useState } from 'react'
import gsap from 'gsap'
import { useSim } from '../sim/store'
import { hhmm } from '../lib/format'
import s from './SignedOut.module.css'

/**
 * The screen a console shows after its operator signs out: who left and when, and a way back.
 * Nothing is asked for: it is a demo, and signing back in just lifts the screen.
 */
export function SignedOut() {
  const signedOut = useSim((st) => st.signedOut)
  const el = useRef<HTMLDivElement>(null)
  const [shown, setShown] = useState(false)
  const [at, setAt] = useState(0)

  useLayoutEffect(() => {
    if (signedOut) {
      setAt(Date.now())
      setShown(true)
    }
  }, [signedOut])

  useLayoutEffect(() => {
    const e = el.current
    if (!e) return
    // the dashboard behind the screen can't be reached with Tab or a screen reader while it is up
    const behind = [...(e.parentElement?.children ?? [])].filter((x): x is HTMLElement => x !== e && x instanceof HTMLElement)
    behind.forEach((x) => (x.inert = signedOut))
    if (signedOut) {
      gsap.killTweensOf(e) // signing out again while the screen is still lifting
      gsap.fromTo(e, { opacity: 0 }, { opacity: 1, duration: 0.5, ease: 'power2.out' })
      gsap.fromTo(e.querySelectorAll('[data-in]'), { opacity: 0, y: 10 }, { opacity: 1, y: 0, duration: 0.6, stagger: 0.07, delay: 0.15, ease: 'power3.out' })
      e.querySelector('button')?.focus()
    } else gsap.to(e, { opacity: 0, duration: 0.45, ease: 'power2.in', onComplete: () => setShown(false) })
  }, [signedOut, shown])

  if (!shown) return null
  return (
    <div ref={el} className={s.screen} role="dialog" aria-modal="true" aria-label="Signed out">
      <svg data-in width="44" height="44" viewBox="0 0 26 26" fill="none" aria-hidden>
        <circle cx="13" cy="13" r="6" stroke="currentColor" strokeWidth="1.2" />
        <ellipse cx="13" cy="13" rx="12" ry="4.6" transform="rotate(-24 13 13)" stroke="currentColor" strokeOpacity=".3" strokeWidth=".8" />
        <circle cx="23.2" cy="8.4" r="1.4" fill="currentColor" fillOpacity=".5" />
      </svg>
      <h1 data-in className={s.title}>
        You're signed out
      </h1>
      <p data-in className={s.sub}>
        M. Reyes · session ended at {hhmm(at)} UTC
      </p>
      <button data-in className={s.again} onClick={() => useSim.getState().setSignedOut(false)}>
        Sign back in
      </button>
      <p data-in className={s.note}>
        Axion Fleet Operations · demo console
      </p>
    </div>
  )
}
