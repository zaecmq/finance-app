import type { Transaction } from '../db/types'

/**
 * Money lent / borrowed / returned moves between people, it is not spending or earning:
 * it changes balances but stays out of totals, insights and charts.
 */
export const countsInStats = (tx: Pick<Transaction, 'debtId' | 'type'>) =>
  !tx.debtId && tx.type !== 'transfer'

/** Amount that counts as my spending / earning: for a shared expense only my part. */
export const statAmount = (tx: Pick<Transaction, 'amount' | 'type' | 'splitShare'>) =>
  tx.type === 'expense' && tx.splitShare ? Math.max(0, tx.amount - tx.splitShare) : tx.amount
