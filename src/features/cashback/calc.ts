import type { Account, Transaction } from '../../shared/db/types'

/** default smallest withdrawal: 100 ₴ */
export const DEFAULT_MIN = 100_00

export interface CashbackState {
  account: Account
  /** earned on this card's expenses */
  earned: number
  /** already taken out (before tax) */
  withdrawn: number
  /** ready to withdraw now */
  available: number
  min: number
  /** tax, % */
  tax: number
  canWithdraw: boolean
  lastWithdrawal?: Transaction
}

/** what is left after tax */
export const afterTax = (gross: number, taxPct: number) =>
  Math.max(0, Math.round(gross * (1 - Math.min(100, Math.max(0, taxPct)) / 100)))

/**
 * Cashback per card. Earned = the `cashback` of the card's expenses; withdrawn = withdrawals made
 * in the app (`cashbackFrom`) plus, for bank-imported cards, the bank's own "cashback" incomes
 * on that card (gross worked back from the net through the tax).
 */
export function cashbackByCard(
  accounts: Account[],
  txs: Transaction[],
  cashbackCategoryIds: Set<string>,
): CashbackState[] {
  const out: CashbackState[] = []
  for (const a of accounts) {
    if (a.deletedAt) continue
    const tax = a.cashbackTax ?? 0
    let earned = 0
    let withdrawn = 0
    let last: Transaction | undefined
    for (const t of txs) {
      if (t.deletedAt) continue
      if (t.type === 'expense' && t.accountId === a.id && t.cashback) earned += t.cashback
      const fromApp = t.cashbackFrom === a.id
      const fromBank =
        !t.cashbackFrom &&
        t.source === 'monobank' &&
        t.type === 'income' &&
        t.accountId === a.id &&
        !!t.categoryId &&
        cashbackCategoryIds.has(t.categoryId)
      if (fromApp || fromBank) {
        withdrawn += fromApp
          ? (t.cashbackGross ?? t.amount)
          : tax < 100
            ? Math.round(t.amount / (1 - tax / 100))
            : t.amount
        if (!last || t.date > last.date) last = t
      }
    }
    const adjust = a.cashbackAdjust ?? 0
    if (!earned && !withdrawn && !adjust) continue
    const available = Math.max(0, earned - withdrawn + adjust)
    const min = a.cashbackMin ?? DEFAULT_MIN
    out.push({
      account: a,
      earned,
      withdrawn,
      available,
      min,
      tax,
      canWithdraw: available > 0 && available >= min,
      lastWithdrawal: last,
    })
  }
  return out.sort((x, y) => y.available - x.available)
}
