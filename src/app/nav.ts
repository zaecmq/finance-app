import { ChartPie, Ellipsis, House, PiggyBank, ReceiptText, type LucideIcon } from 'lucide-react'
import { create } from 'zustand'
import type { TransactionType } from '../shared/db/types'

export interface NavItem {
  to: string
  labelKey: 'nav.home' | 'nav.transactions' | 'nav.savings' | 'nav.analytics' | 'nav.more'
  icon: LucideIcon
}

export const NAV_ITEMS: NavItem[] = [
  { to: '/', labelKey: 'nav.home', icon: House },
  { to: '/transactions', labelKey: 'nav.transactions', icon: ReceiptText },
  { to: '/savings', labelKey: 'nav.savings', icon: PiggyBank },
  { to: '/analytics', labelKey: 'nav.analytics', icon: ChartPie },
  { to: '/more', labelKey: 'nav.more', icon: Ellipsis },
]

/** Global "add transaction" sheet, opened from the + button or the round actions. */
interface AddSheetState {
  open: boolean
  type: TransactionType | null
  show: (type?: TransactionType) => void
  hide: () => void
}

export const useAddSheet = create<AddSheetState>((set) => ({
  open: false,
  type: null,
  show: (type) => set({ open: true, type: type ?? null }),
  hide: () => set({ open: false }),
}))
