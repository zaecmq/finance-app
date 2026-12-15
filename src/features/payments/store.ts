import { create } from 'zustand'
import type { DebtDirection, LoanKind } from './types'

/** Which payments sheet is open. `null` id in a form = create new. */
interface PaymentSheets {
  recurringForm: { id: string | null } | null
  debtForm: { id: string | null; direction: DebtDirection } | null
  debtId: string | null
  loanForm: { id: string | null; kind: LoanKind } | null
  loanId: string | null
  editRecurring: (id?: string | null) => void
  editDebt: (id?: string | null, direction?: DebtDirection) => void
  openDebt: (id: string | null) => void
  editLoan: (id?: string | null, kind?: LoanKind) => void
  openLoan: (id: string | null) => void
  closeForms: () => void
}

export const usePaymentSheets = create<PaymentSheets>((set) => ({
  recurringForm: null,
  debtForm: null,
  debtId: null,
  loanForm: null,
  loanId: null,
  editRecurring: (id = null) => set({ recurringForm: { id } }),
  editDebt: (id = null, direction = 'i_owe') => set({ debtForm: { id, direction }, debtId: null }),
  openDebt: (id) => set({ debtId: id }),
  editLoan: (id = null, kind = 'credit') => set({ loanForm: { id, kind }, loanId: null }),
  openLoan: (id) => set({ loanId: id }),
  closeForms: () => set({ recurringForm: null, debtForm: null, loanForm: null }),
}))
