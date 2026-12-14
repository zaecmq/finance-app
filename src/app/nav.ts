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

/** Global transaction sheet: add (optionally with a type/account) or edit an existing one. */
interface TxSheetState {
  open: boolean
  type: TransactionType
  editId: string | null
  accountId: string | null
  show: (type?: TransactionType, accountId?: string) => void
  edit: (id: string) => void
  hide: () => void
}

export const useTxSheet = create<TxSheetState>((set) => ({
  open: false,
  type: 'expense',
  editId: null,
  accountId: null,
  show: (type = 'expense', accountId) =>
    set({ open: true, type, editId: null, accountId: accountId ?? null }),
  edit: (id) => set({ open: true, editId: id }),
  hide: () => set({ open: false }),
}))

/** Global account sheet: create (editId = null) or edit. */
interface AccountSheetState {
  open: boolean
  editId: string | null
  show: (editId?: string) => void
  hide: () => void
}

export const useAccountSheet = create<AccountSheetState>((set) => ({
  open: false,
  editId: null,
  show: (editId) => set({ open: true, editId: editId ?? null }),
  hide: () => set({ open: false }),
}))
