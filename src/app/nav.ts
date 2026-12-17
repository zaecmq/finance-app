import type { AiReceipt } from '../features/ai/smartInput'
import { ChartPie, Ellipsis, House, PiggyBank, ReceiptText, type LucideIcon } from 'lucide-react'
import { create } from 'zustand'
import type { TransactionType } from '../shared/db/types'
import type { QuickDraft } from '../features/quick/parse'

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
  /** a draft from the quick text input, to correct before saving */
  prefill: QuickDraft | null
  show: (type?: TransactionType, accountId?: string) => void
  showDraft: (draft: QuickDraft) => void
  edit: (id: string) => void
  hide: () => void
}

export const useTxSheet = create<TxSheetState>((set) => ({
  open: false,
  type: 'expense',
  editId: null,
  accountId: null,
  prefill: null,
  show: (type = 'expense', accountId) =>
    set({ open: true, type, editId: null, accountId: accountId ?? null, prefill: null }),
  showDraft: (draft) =>
    set({
      open: true,
      type: draft.type,
      editId: null,
      accountId: draft.accountId ?? null,
      prefill: draft,
    }),
  edit: (id) => set({ open: true, editId: id, prefill: null }),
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

/** Quick text input sheet ("кава 60"). */
export const useQuickSheet = create<{
  open: boolean
  text: string
  /** start listening to the microphone right away */
  voice: boolean
  /** a receipt the AI has already read (from the operation form), to save as operations */
  receipt: QuickReceipt | null
  show: (text?: string, voice?: boolean) => void
  showReceipt: (r: QuickReceipt) => void
  hide: () => void
}>((set) => ({
  open: false,
  text: '',
  voice: false,
  receipt: null,
  show: (text = '', voice = false) => set({ open: true, text, voice, receipt: null }),
  showReceipt: (receipt) => set({ open: true, text: '', voice: false, receipt }),
  hide: () => set({ open: false, voice: false }),
}))

export interface QuickReceipt {
  r: AiReceipt
  photo?: Blob
  split: boolean
}
