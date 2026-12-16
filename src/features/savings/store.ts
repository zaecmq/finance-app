import { create } from 'zustand'
import type { HoldingKind } from './types'

interface HoldingSheets {
  formOpen: boolean
  editId: string | null
  kind: HoldingKind | null
  detailsId: string | null
  /** "top up" (deposit/Earn) or "buy more" (crypto/bonds) for this holding */
  topUpId: string | null
  /** shares / ETFs have their own form */
  stockOpen: boolean
  stockEditId: string | null
  addStock: () => void
  editStock: (id: string) => void
  closeStock: () => void
  add: (kind?: HoldingKind) => void
  edit: (id: string) => void
  closeForm: () => void
  details: (id: string) => void
  closeDetails: () => void
  topUp: (id: string) => void
  closeTopUp: () => void
}

export const useHoldingSheets = create<HoldingSheets>((set) => ({
  formOpen: false,
  editId: null,
  kind: null,
  detailsId: null,
  topUpId: null,
  stockOpen: false,
  stockEditId: null,
  addStock: () => set({ stockOpen: true, stockEditId: null, formOpen: false }),
  editStock: (id) => set({ stockOpen: true, stockEditId: id, detailsId: null }),
  closeStock: () => set({ stockOpen: false }),
  add: (kind) => set({ formOpen: true, editId: null, kind: kind ?? null }),
  edit: (id) => set({ formOpen: true, editId: id, detailsId: null }),
  closeForm: () => set({ formOpen: false }),
  details: (id) => set({ detailsId: id }),
  closeDetails: () => set({ detailsId: null }),
  topUp: (id) => set({ topUpId: id }),
  closeTopUp: () => set({ topUpId: null }),
}))
