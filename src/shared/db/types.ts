/**
 * Data model (schema v1). Every record carries sync-ready metadata:
 * id (UUID), createdAt, updatedAt, deletedAt (soft delete). Timestamps are ms since epoch.
 * Money is integer minor units (see shared/lib/money.ts).
 */

export interface BaseEntity {
  id: string
  createdAt: number
  updatedAt: number
  deletedAt?: number | null
}

export type AccountType =
  'cash' | 'bank_card' | 'bank_jar' | 'deposit' | 'bond' | 'crypto_exchange' | 'broker' | 'other'

export type Bank = 'monobank' | 'privatbank' | 'other'

export interface Account extends BaseEntity {
  name: string
  type: AccountType
  currency: string
  bank?: Bank
  icon: string
  color: string
  /** opening balance in minor units */
  initialBalance: number
  includeInTotal: boolean
  /** cashback: tax taken when it is withdrawn, % (entered by the user) */
  cashbackTax?: number
  /** cashback: smallest amount that can be withdrawn (minor units), default 100 ₴ */
  cashbackMin?: number
  /** cashback: correction so the accrued amount matches the bank (minor units) */
  cashbackAdjust?: number
  /** a sole trader's (ФОП) account: incomes on it count as business income */
  isFop?: boolean
  archived: boolean
  order: number
}

export type TransactionType = 'expense' | 'income' | 'transfer'
export type TransactionSource = 'manual' | 'quick_text' | 'voice' | 'receipt' | 'monobank'

export interface Transaction extends BaseEntity {
  type: TransactionType
  accountId: string
  toAccountId?: string
  /** always positive, minor units of `currency` */
  amount: number
  currency: string
  /** for transfers with conversion: amount received, in the target account currency */
  toAmount?: number
  /**
   * Snapshot of the exchange rate at the moment of the operation:
   * how many UAH one unit of `currency` cost. Undefined for UAH.
   * Reports use it so that history does not "float" when rates change.
   */
  fxRate?: number
  categoryId?: string
  tagIds: string[]
  note: string
  /** when it happened (ms) */
  date: number
  source: TransactionSource
  /** id from an import (Monobank) to avoid duplicates */
  externalId?: string
  /** shared expense I paid: id of the debt "they owe me" */
  splitId?: string
  /** shared expense I paid: their part (minor units); only my part counts as my spending */
  splitShare?: number
  /** created from a regular payment */
  recurringId?: string
  /** money lent / borrowed / returned: changes balances, but is not a real expense or income */
  debtId?: string
  /** a credit / installment payment */
  loanId?: string
  /** cashback earned on this expense (minor units of the expense's currency) */
  cashback?: number
  /** cashback withdrawal: from which card's cashback (account id) */
  cashbackFrom?: string
  /** cashback withdrawal: how much was taken off that card's cashback, before tax (its currency) */
  cashbackGross?: number
  /** ФОП: this income on a ФОП account is not business income (a refund, own money) */
  fopExclude?: boolean
  /** ФОП: this expense pays a tax — which one and for which period ('2026-12' / '2026-Q4') */
  fopTax?: 'ep' | 'vz' | 'esv'
  fopPeriod?: string
  receiptImage?: Blob
}

export type CategoryKind = 'expense' | 'income'

export interface Category extends BaseEntity {
  name: string
  /** key for built-in categories so they can be translated */
  builtinKey?: string
  parentId?: string
  kind: CategoryKind
  icon: string
  color: string
  order: number
}

export interface Tag extends BaseEntity {
  name: string
  color: string
}

export interface SettingRow {
  key: string
  value: unknown
  updatedAt: number
}

export interface RateCacheRow {
  /** e.g. "snapshot:nbu" */
  key: string
  data: unknown
  fetchedAt: number
}
