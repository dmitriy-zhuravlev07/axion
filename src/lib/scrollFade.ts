import { useEffect, type RefObject } from 'react'

/**
 * Soft edges on a scrolling list: the top fades in once there is something above, the bottom
 * while there is more below, so the list says it scrolls without a heavy bar. Pair with the
 * global `fade-scroll` class; this only flags which edges have content past them.
 * `on` re-attaches when the list mounts later than its owner, as in the palette.
 */
export function useScrollFade(ref: RefObject<HTMLElement | null>, on = true) {
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const update = () => {
      const above = el.scrollTop > 1
      const below = el.scrollTop + el.clientHeight < el.scrollHeight - 1
      if (el.dataset.fadeTop !== String(above)) el.dataset.fadeTop = String(above)
      if (el.dataset.fadeBottom !== String(below)) el.dataset.fadeBottom = String(below)
    }
    update()
    el.addEventListener('scroll', update, { passive: true })
    // the box resizing, or rows coming and going, can both change what is hidden
    const ro = new ResizeObserver(update)
    ro.observe(el)
    const mo = new MutationObserver(update)
    mo.observe(el, { childList: true, subtree: true })
    return () => {
      el.removeEventListener('scroll', update)
      ro.disconnect()
      mo.disconnect()
    }
  }, [ref, on])
}
