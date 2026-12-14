import { create } from 'zustand'
import type { HoldingKind } from './types'

interface HoldingSheets {
  formOpen: boolean
  editId: string | null
  kind: HoldingKind | null
  detailsId: string | null
  add: (kind?: HoldingKind) => void
  edit: (id: string) => void
  closeForm: () => void
  details: (id: string) => void
  closeDetails: () => void
}

export const useHoldingSheets = create<HoldingSheets>((set) => ({
  formOpen: false,
  editId: null,
  kind: null,
  detailsId: null,
  add: (kind) => set({ formOpen: true, editId: null, kind: kind ?? null }),
  edit: (id) => set({ formOpen: true, editId: id, detailsId: null }),
  closeForm: () => set({ formOpen: false }),
  details: (id) => set({ detailsId: id }),
  closeDetails: () => set({ detailsId: null }),
}))
