import type { Transaction } from '../db/types'

/**
 * Money lent / borrowed / returned moves between people, it is not spending or earning:
 * it changes balances but stays out of totals, insights and charts.
 */
export const countsInStats = (tx: Pick<Transaction, 'debtId' | 'type'>) =>
  !tx.debtId && tx.type !== 'transfer'
