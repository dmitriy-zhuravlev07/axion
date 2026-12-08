import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useSim } from '../sim/store'
import { TAB_LABEL, TAB_ORDER } from '../sim/actions'
import { Segmented } from './Segmented'
import { ViewSwitch } from './ViewSwitch'
import { Icon } from './Icon'
import { Notifications, Operator } from './TopMenus'
import { PHONE } from '../lib/media'
import type { Incident } from '../sim/incident'
import s from './TopBar.module.css'

function Logo() {
  return (
    <div className={s.brand}>
      <svg width="26" height="26" viewBox="0 0 26 26" fill="none" aria-hidden>
        <circle cx="13" cy="13" r="6" stroke="currentColor" strokeWidth="1.5" />
        <ellipse cx="13" cy="13" rx="12" ry="4.6" transform="rotate(-24 13 13)" stroke="currentColor" strokeOpacity=".4" />
        <circle cx="23.2" cy="8.4" r="1.6" fill="var(--accent)" />
      </svg>
      <span className={s.word}>AXION</span>
      <span className={s.divider} />
      <span className={s.product}>Fleet Operations</span>
    </div>
  )
}

/** `incident` is the one being followed, dismissed or not: the notifications keep it. */
export function TopBar({ incident }: { incident: Incident | null }) {
  const tab = useSim((st) => st.tab)
  const setTab = useSim((st) => st.setTab)
  // phones scroll as a page: once the panels cover the globe, its switch steps out of the way
  const [scrolled, setScrolled] = useState(false)
  useEffect(() => {
    const f = () => setScrolled(scrollY > 40)
    f()
    addEventListener('scroll', f, { passive: true })
    return () => removeEventListener('scroll', f)
  }, [])
  // phones: the nav scrolls sideways; the section on screen stays in view
  const nav = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const n = nav.current
    const b = n && [...n.querySelectorAll('button')].find((x) => x.textContent === TAB_LABEL[tab])
    if (!n || !b || n.scrollWidth <= n.clientWidth) return
    n.scrollTo({ left: b.offsetLeft - (n.clientWidth - b.offsetWidth) / 2, behavior: 'smooth' })
  }, [tab])
  // the strip fades at an edge with tabs past it, so it reads as one that scrolls
  useEffect(() => {
    const n = nav.current!
    const f = () => {
      n.dataset.more = [n.scrollLeft > 1 && 'left', n.scrollLeft + n.clientWidth < n.scrollWidth - 1 && 'right'].filter(Boolean).join(' ')
    }
    // Phones: tabs keep their own widths, and their side padding is picked (within a narrow
    // range) so the strip's edge cuts the next tab near its middle. A tab that ends right at
    // the edge would make the strip look complete. If all five fit, they share it evenly.
    let lastW = 0
    const fit = () => {
      const W = n.clientWidth
      if (!matchMedia(PHONE).matches || W === lastW) return
      lastW = W
      // the labels themselves: the buttons may be stretched to fill
      const range = document.createRange()
      const text = [...n.querySelectorAll('button')].map((b) => {
        range.selectNodeContents(b)
        return range.getBoundingClientRect().width
      })
      const lead = 4
      const all = (p: number) => lead * 2 + text.reduce((a, w) => a + w + 2 * p, 0)
      if (all(12) <= W) {
        n.dataset.fit = ''
        n.style.removeProperty('--tab-pad')
        return
      }
      delete n.dataset.fit
      let best = 14
      let score = Infinity
      for (let p = 12; p <= 20; p += 0.5) {
        let x = lead
        for (const w of text) {
          const end = x + w + 2 * p
          if (x < W && end > W) {
            // how far from the middle of the tab the edge falls, plus a pull towards 14 px
            const off = Math.abs((W - x) / (end - x) - 0.5) + Math.abs(p - 14) / 40
            if (off < score) [score, best] = [off, p]
          }
          x = end
        }
      }
      n.style.setProperty('--tab-pad', `${best}px`)
    }
    fit()
    f()
    // label widths change once the web font arrives
    document.fonts.ready.then(() => {
      lastW = 0
      fit()
      f()
    })
    n.addEventListener('scroll', f, { passive: true })
    // the strip or the tabs in it changing size can both change what is hidden
    const ro = new ResizeObserver(() => {
      fit()
      f()
    })
    ro.observe(n)
    if (n.firstElementChild) ro.observe(n.firstElementChild)
    return () => {
      n.removeEventListener('scroll', f)
      ro.disconnect()
    }
  }, [])

  // what sticks under the header on phones needs its height
  const bar = useRef<HTMLElement>(null)
  useLayoutEffect(() => {
    const el = bar.current!
    const doc = document.documentElement
    const ro = new ResizeObserver(() => doc.style.setProperty('--head-h', `${el.offsetHeight}px`))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  return (
    <header ref={bar} className={s.bar} data-anim="top" data-scrolled={scrolled || undefined}>
      <Logo />
      <div className={s.center}>
        <nav className={`panel ${s.pill}`}>
          {/* the strip scrolls inside the pill on phones; the pill's edge stays where it is */}
          <div ref={nav} className={s.navScroll}>
            <Segmented
              ariaLabel="Sections"
              variant="tabs"
              value={tab}
              onChange={setTab}
              options={TAB_ORDER.map((t) => ({ value: t, label: TAB_LABEL[t] }))}
            />
          </div>
        </nav>
        <div className={`panel ${s.pill} ${tab !== 'overview' ? s.idle : ''}`} inert={tab !== 'overview'}>
          <ViewSwitch />
        </div>
      </div>
      <div className={s.right}>
        <button className={`panel ${s.search}`} onClick={() => useSim.getState().setPalette(true)}>
          <Icon name="search" size={15} />
          <span>Search</span>
          <kbd className={s.kbd}>Ctrl K</kbd>
        </button>
        <div className={`panel ${s.cluster}`}>
          <Notifications incident={incident} />
          <Operator />
        </div>
      </div>
    </header>
  )
}
