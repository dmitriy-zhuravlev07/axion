import { useEffect, useLayoutEffect, useRef } from 'react'
import { create } from 'zustand'
import gsap from 'gsap'
import { goLive, isLive } from '../sim/clock'
import { Icon } from './Icon'
import s from './Toasts.module.css'

export interface Toast {
  id: number
  title: string
  body: string
}

interface ToastStore {
  list: Toast[]
  push: (t: Omit<Toast, 'id'>) => void
  remove: (id: number) => void
}

let seq = 0
export const useToasts = create<ToastStore>((set) => ({
  list: [],
  push: (t) => set((st) => ({ list: [...st.list.slice(-2), { ...t, id: ++seq }] })),
  remove: (id) => set((st) => ({ list: st.list.filter((x) => x.id !== id) })),
}))

const LIFETIME_MS = 6000

function Item({ t }: { t: Toast }) {
  const ref = useRef<HTMLDivElement>(null)
  const remove = useToasts((st) => st.remove)
  const live = isLive()

  const leave = () => gsap.to(ref.current, { opacity: 0, y: 10, scale: 0.98, duration: 0.3, ease: 'power2.in', onComplete: () => remove(t.id) })

  useLayoutEffect(() => {
    gsap.fromTo(ref.current, { opacity: 0, y: 14, scale: 0.97 }, { opacity: 1, y: 0, scale: 1, duration: 0.5, ease: 'power3.out' })
  }, [])
  useEffect(() => {
    const id = setTimeout(leave, LIFETIME_MS)
    return () => clearTimeout(id)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  return (
    <div ref={ref} className={`panel ${s.toast}`}>
      <span className={s.icon}>
        <Icon name="check" size={14} />
      </span>
      <span className={s.text}>
        <span className={s.title}>{t.title}</span>
        <span className={s.body}>{t.body}</span>
      </span>
      {!live && (
        <button
          className={s.action}
          onClick={() => {
            goLive()
            leave()
          }}
        >
          Back to live
        </button>
      )}
      <button className={s.close} onClick={leave} aria-label="Dismiss">
        <Icon name="close" size={13} />
      </button>
    </div>
  )
}

/** Short confirmations above the time dock; each leaves on its own after a few seconds. */
export function Toasts() {
  const list = useToasts((st) => st.list)
  return (
    <div className={s.stack} aria-live="polite">
      {list.map((t) => (
        <Item key={t.id} t={t} />
      ))}
    </div>
  )
}
