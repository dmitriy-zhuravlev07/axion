import { useEffect } from 'react'
import { useSim } from '../sim/store'
import { TAB_ORDER, act } from '../sim/actions'

/** Keys shown in the palette next to what they do. */
export const KEYS = {
  palette: 'Ctrl K',
  tabs: ['1', '2', '3', '4', '5'],
  view: 'M',
  play: 'Space',
  slower: '[',
  faster: ']',
  live: 'L',
  back: '←',
  forward: '→',
  prev: '↑',
  next: '↓',
}

const typing = (el: EventTarget | null) => el instanceof HTMLElement && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName))

/**
 * Global shortcuts. Ctrl/⌘ K works everywhere; the rest stay out of the way while typing
 * or while the palette is open. Arrows move time (Shift for an hour) and the selection.
 */
export function useHotkeys() {
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      const { paletteOpen, setPalette, signedOut } = useSim.getState()
      if (signedOut) return
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setPalette(!paletteOpen)
        return
      }
      // Esc closes the palette even if focus wandered out of its field
      if (paletteOpen && e.key === 'Escape') return setPalette(false)
      if (paletteOpen || typing(e.target) || e.ctrlKey || e.metaKey || e.altKey) return
      // let a focused button keep Space and Enter
      if (e.target instanceof HTMLButtonElement && (e.key === ' ' || e.key === 'Enter')) return

      const n = Number(e.key)
      if (n >= 1 && n <= TAB_ORDER.length) return act.tab(TAB_ORDER[n - 1])
      switch (e.key) {
        case ' ':
          e.preventDefault()
          return act.playPause()
        case 'ArrowLeft':
          e.preventDefault()
          return act.shift(-(e.shiftKey ? 3600e3 : 600e3))
        case 'ArrowRight':
          e.preventDefault()
          return act.shift(e.shiftKey ? 3600e3 : 600e3)
        case 'ArrowUp':
          e.preventDefault()
          return act.step(-1)
        case 'ArrowDown':
          e.preventDefault()
          return act.step(1)
        case '[':
          return act.slower()
        case ']':
          return act.faster()
        case 'l':
        case 'L':
          return act.live()
        case 'm':
        case 'M':
          return act.toggleView()
        case '?':
          return setPalette(true)
      }
    }
    window.addEventListener('keydown', down)
    return () => window.removeEventListener('keydown', down)
  }, [])
}
