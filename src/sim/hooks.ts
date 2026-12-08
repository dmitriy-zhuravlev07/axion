import { useMemo } from 'react'
import { FLEET } from '../data/fleet'
import { useSimNow } from './clock'
import { linkHistory, nextContact, stateAt, type SatState } from './model'

/** Every spacecraft's state, refreshed at `hz`. */
export function useFleetStates(hz = 2): Record<string, SatState> {
  const t = useSimNow(hz)
  return useMemo(() => Object.fromEntries(FLEET.map((d) => [d.id, stateAt(d.id, t)!])), [t])
}

/** Everything the detail panel needs for one spacecraft. */
export function useSatView(id: string, hz = 4) {
  const t = useSimNow(hz)
  return useMemo(
    () => ({ t, state: stateAt(id, t)!, history: linkHistory(id, t), next: nextContact(id, t) }),
    [id, t],
  )
}
