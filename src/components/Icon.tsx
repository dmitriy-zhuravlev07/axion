import type { JSX } from 'react'

const PATHS = {
  search: (
    <>
      <circle cx="11" cy="11" r="6.5" />
      <path d="m20 20-4.2-4.2" />
    </>
  ),
  bell: (
    <>
      <path d="M6.5 9.5a5.5 5.5 0 0 1 11 0c0 5 2 6.5 2 6.5h-15s2-1.5 2-6.5" />
      <path d="M10.3 19.5a1.9 1.9 0 0 0 3.4 0" />
    </>
  ),
  play: <path d="M8 5.5v13l10-6.5z" fill="currentColor" stroke="none" />,
  pause: <path d="M9 6v12M15 6v12" />,
  alert: (
    <>
      <path d="M12 4 3 19.5h18z" />
      <path d="M12 10v4.5M12 17v.01" />
    </>
  ),
  close: <path d="M7 7l10 10M17 7 7 17" />,
  minus: <path d="M7 12h10" />,
  check: <path d="m6.5 12.5 3.5 3.5 7.5-8" />,
  uplink: (
    <>
      <path d="M12 20v-9" />
      <path d="M8.5 8.5a5 5 0 0 1 7 0M6 6a8.5 8.5 0 0 1 12 0" />
    </>
  ),
  chart: <path d="M4.5 18.5h15M6.5 15l4-5 3 3 4.5-6" />,
  logout: <path d="M13.5 7.5V6a1.5 1.5 0 0 0-1.5-1.5H6A1.5 1.5 0 0 0 4.5 6v12A1.5 1.5 0 0 0 6 19.5h6a1.5 1.5 0 0 0 1.5-1.5v-1.5M9.5 12h10M16.5 9l3 3-3 3" />,
  up: <path d="M12 18V6M7 11l5-5 5 5" />,
  down: <path d="M12 6v12M7 13l5 5 5-5" />,
  plus: <path d="M7 12h10M12 7v10" />,
  sun: (
    <>
      <circle cx="12" cy="12" r="3.5" />
      <path d="M12 3.5v2M12 18.5v2M3.5 12h2M18.5 12h2M6 6l1.4 1.4M16.6 16.6 18 18M6 18l1.4-1.4M16.6 7.4 18 6" />
    </>
  ),
  shade: (
    <>
      <circle cx="12" cy="12" r="7" />
      <path d="M12 5a7 7 0 0 0 0 14z" fill="currentColor" stroke="none" />
    </>
  ),
} satisfies Record<string, JSX.Element>

/** Only names that exist: a typo fails the build instead of drawing nothing. */
export type IconName = keyof typeof PATHS

export function Icon({ name, size = 16 }: { name: IconName; size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.5}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      {PATHS[name]}
    </svg>
  )
}
