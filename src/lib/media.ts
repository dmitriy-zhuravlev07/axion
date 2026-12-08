import { useSyncExternalStore } from 'react'

/**
 * The compact layout's breakpoint, shared with the CSS (`max-width: 1023px`): phones in either
 * orientation and tablets held upright get one scrolling column; from 1024 px the desktop grid.
 */
export const PHONE_MAX = 1023
export const PHONE = `(max-width: ${PHONE_MAX}px)`

const subscribe = (f: () => void) => {
  const m = matchMedia(PHONE)
  m.addEventListener('change', f)
  return () => m.removeEventListener('change', f)
}

/** The visitor asked their system for less motion. */
export const REDUCED_MOTION = '(prefers-reduced-motion: reduce)'
export const reducedMotion = () => matchMedia(REDUCED_MOTION).matches

/** True while the window is phone-sized; follows resizes and rotation. */
export const usePhone = () => useSyncExternalStore(subscribe, () => matchMedia(PHONE).matches)
