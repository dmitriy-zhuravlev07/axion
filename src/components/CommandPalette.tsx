import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import gsap from 'gsap'
import { CLASS_LABEL, FLEET, FLEET_BY_ID, type Status } from '../data/fleet'
import { commandsFor } from '../sim/commands'
import { clock } from '../sim/clock'
import { nextContact } from '../sim/model'
import { useSim } from '../sim/store'
import { TAB_LABEL, TAB_ORDER, act } from '../sim/actions'
import { KEYS } from '../lib/hotkeys'
import { hhmm } from '../lib/format'
import { Icon } from './Icon'
import { StatusDot } from './Status'
import { useScrollFade } from '../lib/scrollFade'
import s from './CommandPalette.module.css'

interface Item {
  id: string
  group: string
  label: string
  hint?: ReactNode
  keys?: string
  /** Extra words it answers to */
  words?: string
  run: () => void
}

/** Every word of the query must start a word of the item; earlier and fuller matches rank higher. */
function score(item: Item, words: string[]) {
  if (!words.length) return 1
  const hay = `${item.label} ${item.words ?? ''}`.toLowerCase()
  const tokens = hay.split(/[\s·,/-]+/)
  let total = 0
  for (const w of words) {
    const i = tokens.findIndex((tk) => tk.startsWith(w))
    if (i < 0) return 0
    total += 10 - Math.min(i, 9) + (tokens[i] === w ? 3 : 0)
  }
  return total
}

/** Ctrl K: jump to a spacecraft, a screen or a command, or move time, without leaving the keyboard. */
export function CommandPalette({ statuses }: { statuses: Record<string, Status> }) {
  const open = useSim((st) => st.paletteOpen)
  const setPalette = useSim((st) => st.setPalette)
  const selectedId = useSim((st) => st.selectedId)
  const [mounted, setMounted] = useState(open)
  const [query, setQuery] = useState('')
  const [active, setActive] = useState(0)
  const overlay = useRef<HTMLDivElement>(null)
  const panel = useRef<HTMLDivElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const listRef = useRef<HTMLDivElement>(null)
  /** Where focus was before the palette opened: it goes back there on close */
  const returnFocus = useRef<HTMLElement | null>(null)
  useScrollFade(listRef, mounted)

  // stay mounted through the closing animation
  useEffect(() => {
    if (open) {
      if (!returnFocus.current) returnFocus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null
      setMounted(true)
      setQuery('')
      setActive(0)
    } else if (mounted) {
      const back = returnFocus.current
      returnFocus.current = null
      if (back?.isConnected && back !== document.body) back.focus({ preventScroll: true })
      gsap.to(panel.current, { opacity: 0, y: -6, scale: 0.985, duration: 0.16, ease: 'power2.in' })
      gsap.to(overlay.current, { opacity: 0, duration: 0.2, onComplete: () => setMounted(false) })
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])
  useLayoutEffect(() => {
    if (!open || !mounted) return
    // reopened while still closing: the closing tweens must not finish and unmount it
    gsap.killTweensOf([overlay.current, panel.current])
    gsap.fromTo(overlay.current, { opacity: 0 }, { opacity: 1, duration: 0.2 })
    gsap.fromTo(panel.current, { opacity: 0, y: -10, scale: 0.98 }, { opacity: 1, y: 0, scale: 1, duration: 0.35, ease: 'power3.out' })
    input.current?.focus()
  }, [open, mounted])

  const words = query.toLowerCase().split(/\s+/).filter(Boolean)
  // a craft named in the query becomes the target of its commands: "kestrel-1 radiator"
  const named = FLEET.find((d) => words.includes(d.name.toLowerCase()))
  const target = named ?? FLEET_BY_ID[selectedId]
  const rest = named ? words.filter((w) => w !== named.name.toLowerCase()) : words

  const results = useMemo(() => {
    if (!mounted) return []
    const close = (f: () => void) => () => {
      setPalette(false)
      f()
    }
    const next = nextContact(target.id, clock.t)
    const items: Item[] = [
      ...FLEET.map<Item>((d) => ({
        id: `sat-${d.id}`,
        group: 'Spacecraft',
        label: d.name,
        words: `${CLASS_LABEL[d.cls]} ${statuses[d.id]}`,
        hint: (
          <>
            <StatusDot status={statuses[d.id] ?? 'nominal'} />
            {CLASS_LABEL[d.cls]}
          </>
        ),
        run: close(() => useSim.getState().select(d.id)),
      })),
      ...TAB_ORDER.map<Item>((t, i) => ({
        id: `tab-${t}`,
        group: 'Screens',
        label: TAB_LABEL[t],
        words: 'screen tab go',
        keys: KEYS.tabs[i],
        run: close(() => act.tab(t)),
      })),
      ...commandsFor(target.cls).map<Item>((c) => ({
        id: `cmd-${c.key}`,
        group: `Commands · ${target.name}`,
        label: c.name,
        words: `${c.group} command send`,
        hint: c.hazardous ? 'Needs confirmation' : `${c.execS} s on board`,
        run: close(() => useSim.getState().prepare(target.id, c.key)),
      })),
      {
        id: 'skip',
        group: 'Time',
        label: `Skip to ${target.name}'s next pass`,
        words: 'jump contact aos fast forward',
        hint: next && !next.active ? `${next.station} · ${hhmm(next.aos)}` : 'In contact now',
        run: close(() => act.skipToPass(target.id)),
      },
      { id: 'live', group: 'Time', label: 'Go live', words: 'real time now', keys: KEYS.live, run: close(act.live) },
      { id: 'play', group: 'Time', label: 'Play or pause', words: 'stop resume', keys: KEYS.play, run: close(act.playPause) },
      { id: 'faster', group: 'Time', label: 'Faster', words: 'speed up', keys: KEYS.faster, run: close(act.faster) },
      { id: 'slower', group: 'Time', label: 'Slower', words: 'speed down', keys: KEYS.slower, run: close(act.slower) },
      { id: 'back', group: 'Time', label: 'Back 10 minutes', words: 'rewind earlier', hint: 'Shift for an hour', keys: KEYS.back, run: close(() => act.shift(-600e3)) },
      { id: 'fwd', group: 'Time', label: 'Forward 10 minutes', words: 'later ahead', hint: 'Shift for an hour', keys: KEYS.forward, run: close(() => act.shift(600e3)) },
      { id: 'globe', group: 'View', label: 'Globe', words: 'view 3d earth', keys: KEYS.view, run: close(() => act.setView('globe')) },
      { id: 'map', group: 'View', label: 'Map', words: 'view 2d flat ground track', keys: KEYS.view, run: close(() => act.setView('map')) },
      { id: 'prev', group: 'View', label: 'Previous spacecraft', words: 'select up', keys: KEYS.prev, run: close(() => act.step(-1)) },
      { id: 'next', group: 'View', label: 'Next spacecraft', words: 'select down', keys: KEYS.next, run: close(() => act.step(1)) },
    ]
    // with no query: screens, the target's commands, then time and view; spacecraft come with a query
    const scored = items
      .map((it) => ({ it, sc: it.group.startsWith('Commands') ? score(it, rest) : score(it, words) }))
      .filter(({ it, sc }) => sc > 0 && (words.length || it.group !== 'Spacecraft'))
    if (words.length) scored.sort((a, b) => b.sc - a.sc)
    return scored.map((x) => x.it)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mounted, query, statuses, target.id])

  // group in order of first appearance, so the best match leads
  const groups: { name: string; items: Item[] }[] = []
  for (const it of results) {
    const g = groups.find((x) => x.name === it.group)
    if (g) g.items.push(it)
    else groups.push({ name: it.group, items: [it] })
  }
  const flat = groups.flatMap((g) => g.items)
  const cur = Math.min(active, flat.length - 1)

  useEffect(() => {
    listRef.current?.querySelector('[data-active="true"]')?.scrollIntoView({ block: 'nearest' })
  }, [cur])

  if (!mounted) return null

  const key = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault()
      setPalette(false)
    } else if (e.key === 'ArrowDown') {
      e.preventDefault()
      setActive((cur + 1) % Math.max(1, flat.length))
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setActive((cur - 1 + flat.length) % Math.max(1, flat.length))
    } else if (e.key === 'Enter') {
      e.preventDefault()
      flat[cur]?.run()
    } else if (e.key === 'Tab') {
      // the search field is the palette's only stop: focus stays inside the dialog
      e.preventDefault()
    }
  }

  return (
    <div ref={overlay} className={s.overlay} onPointerDown={(e) => e.target === overlay.current && setPalette(false)}>
      <div ref={panel} className={`panel ${s.panel}`} role="dialog" aria-modal="true" aria-label="Command palette">
        <div className={s.inputRow}>
          <Icon name="search" size={16} />
          <input
            ref={input}
            className={s.input}
            value={query}
            placeholder="Spacecraft, screens, commands, time…"
            onChange={(e) => {
              setQuery(e.target.value)
              setActive(0)
            }}
            onKeyDown={key}
            aria-label="Search"
            role="combobox"
            aria-expanded={flat.length > 0}
            aria-controls="palette-list"
            aria-autocomplete="list"
            aria-activedescendant={flat[cur] ? `palette-${flat[cur].id}` : undefined}
          />
          <kbd className={s.kbd}>Esc</kbd>
        </div>
        <div ref={listRef} id="palette-list" className={`${s.list} fade-scroll`} role="listbox" aria-label="Results">
          {!flat.length && <p className={s.empty}>Nothing matches “{query}”</p>}
          {groups.map((g, gi) => (
            <section key={g.name} role="group" aria-labelledby={`palette-g-${gi}`}>
              <h3 className={s.group} id={`palette-g-${gi}`}>{g.name}</h3>
              {g.items.map((it) => {
                const i = flat.indexOf(it)
                return (
                  <button
                    key={it.id}
                    id={`palette-${it.id}`}
                    role="option"
                    aria-selected={i === cur}
                    tabIndex={-1}
                    className={s.item}
                    data-active={i === cur}
                    onPointerMove={() => i !== cur && setActive(i)} onClick={it.run}>
                    <span className={s.label}>{it.label}</span>
                    {it.hint && <span className={s.hint}>{it.hint}</span>}
                    {it.keys && <kbd className={s.kbd}>{it.keys}</kbd>}
                  </button>
                )
              })}
            </section>
          ))}
        </div>
        <footer className={s.foot}>
          <span>
            <kbd className={s.kbd}>↑</kbd>
            <kbd className={s.kbd}>↓</kbd> to move
          </span>
          <span>
            <kbd className={s.kbd}>Enter</kbd> to run
          </span>
          <span className={s.tip}>Name a spacecraft to command it: “kestrel-1 radiator”</span>
        </footer>
      </div>
    </div>
  )
}
