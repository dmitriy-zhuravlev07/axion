import { create } from 'zustand'
import { useSim } from '../sim/store'
import { PHONE } from './media'

/** On phones the selected craft's card is a sheet: whether it is open, shared by every screen. */
export const useCard = create<{ open: boolean; setOpen: (open: boolean) => void }>((set) => ({
  open: false,
  setOpen: (open) => set({ open }),
}))

/** Selects a spacecraft; on a phone also brings its card up, since there is no card beside the list. */
export function showCraft(id: string) {
  useSim.getState().select(id)
  if (matchMedia(PHONE).matches) useCard.getState().setOpen(true)
}
