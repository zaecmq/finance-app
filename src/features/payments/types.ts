import type { BaseEntity } from '../../shared/db/types'

/* ---------- Regular payments & subscriptions ---------- */

export type Freq = 'day' | 'week' | 'month' | 'year'

export interface Recurring extends BaseEntity {
  name: string
  type: 'expense' | 'income'
  /** minor units of `currency` (= account currency) */
  amount: number
  currency: string
  accountId: string
  categoryId?: string | null
  tagIds: string[]
  freq: Freq
  /** every N days / weeks / months / years */
  every: number
  /** first occurrence (ms); the rest are counted from it so "31st" stays the last day */
  startDate: number
  /** how many occurrences are already done (created or skipped) */
  done: number
  endDate?: number | null
  /** create the operation automatically; otherwise remind and confirm with one tap */
  auto: boolean
  active: boolean
  icon: string
  color: string
}

/* ---------- Personal debts ---------- */

export type DebtDirection = 'i_owe' | 'owed_to_me'

export interface DebtPayment {
  id: string
  date: number
  /** minor units */
  amount: number
  txId?: string
}

export interface Debt extends BaseEntity {
  direction: DebtDirection
  person: string
  /** minor units */
  amount: number
  currency: string
  date: number
  dueDate?: number | null
  note: string
  /** when set, the money went through this account (an operation was created) */
  accountId?: string | null
  txId?: string | null
  payments: DebtPayment[]
  closedAt?: number | null
  /**
   * Shared expense. "They owe me": my operation (splitId) holds the whole sum.
   * "I owe" (they paid): when I pay back, the payment is a real expense in this category.
   */
  fromSplit?: boolean
  categoryId?: string | null
}

/* ---------- Credits & installments ---------- */

export type LoanKind = 'credit' | 'installment'
/** annuity = equal payments; equal = equal body + interest on the rest; fixed = bank's amount */
export type LoanMethod = 'annuity' | 'equal' | 'fixed'

export interface LoanPaid {
  /** payment number, 1-based */
  n: number
  date: number
  /** minor units */
  amount: number
  txId?: string
}

export interface Loan extends BaseEntity {
  kind: LoanKind
  /** "iPhone 16", "Кредит на ремонт" */
  name: string
  /** bank / shop */
  lender: string
  /** minor units */
  principal: number
  currency: string
  /** % per year (credit) */
  rate: number
  /** % of the original amount charged every month (installment commission, credit card fee) */
  monthlyFeePct: number
  /** minor units, paid once at the start */
  oneTimeFee: number
  method: LoanMethod
  /** minor units, for method = fixed */
  fixedPayment?: number | null
  /** number of monthly payments */
  count: number
  /** date of issue / purchase */
  startDate: number
  /** date of the first payment; the next ones are monthly from it */
  firstPayment: number
  /** pay from this account */
  accountId?: string | null
  categoryId?: string | null
  paid: LoanPaid[]
  closedAt?: number | null
  note: string
  icon: string
  color: string
}
