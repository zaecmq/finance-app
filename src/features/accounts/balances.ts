import type { Account, Transaction } from '../../shared/db/types'
import { convert, type RatesToUAH } from '../../shared/lib/rates'

/** Balance of every account in its own currency (minor units). */
export function computeBalances(
  accounts: Pick<Account, 'id' | 'initialBalance'>[],
  transactions: Transaction[],
): Map<string, number> {
  const map = new Map<string, number>()
  for (const a of accounts) map.set(a.id, a.initialBalance)
  const add = (id: string | undefined, delta: number) => {
    if (!id || !map.has(id)) return
    map.set(id, map.get(id)! + delta)
  }
  for (const tx of transactions) {
    if (tx.deletedAt) continue
    if (tx.type === 'income') add(tx.accountId, tx.amount)
    else if (tx.type === 'expense') add(tx.accountId, -tx.amount)
    else {
      add(tx.accountId, -tx.amount)
      add(tx.toAccountId, tx.toAmount ?? tx.amount)
    }
  }
  return map
}

export interface TotalResult {
  total: number
  /** accounts that could not be converted (no rate yet) */
  missing: string[]
}

/** Sum of balances of accounts included in the total, converted to one currency. */
export function totalIn(
  currency: string,
  accounts: Account[],
  balances: Map<string, number>,
  rates: RatesToUAH | undefined,
): TotalResult {
  let total = 0
  const missing: string[] = []
  for (const a of accounts) {
    if (a.deletedAt || a.archived || !a.includeInTotal) continue
    const v = convert(balances.get(a.id) ?? 0, a.currency, currency, rates)
    if (v === null) missing.push(a.currency)
    else total += v
  }
  return { total, missing: [...new Set(missing)] }
}
