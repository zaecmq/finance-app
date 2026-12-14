import type { Account, Category, Tag, Transaction, TransactionType } from '../../shared/db/types'

export interface TxFilter {
  text?: string
  type?: TransactionType
  accountId?: string
  /** includes its subcategories */
  categoryId?: string
  tagId?: string
  /** ms, inclusive */
  from?: number
  /** ms, exclusive */
  to?: number
  /** minor units, compared with the operation amount */
  minAmount?: number
  maxAmount?: number
}

export interface FilterContext {
  accounts: Map<string, Account>
  categories: Map<string, Category>
  tags: Map<string, Tag>
  /** translated display name of a category */
  categoryName: (c: Category) => string
}

export const isFilterEmpty = (f: TxFilter) =>
  Object.values(f).every((v) => v === undefined || v === '')

/** Number of active filters, not counting the search text. */
export const activeFilterCount = (f: TxFilter) =>
  Object.entries(f).filter(([k, v]) => k !== 'text' && v !== undefined && v !== '').length

export function filterTransactions(
  txs: Transaction[],
  f: TxFilter,
  ctx: FilterContext,
): Transaction[] {
  const needle = f.text?.trim().toLocaleLowerCase()
  return txs.filter((tx) => {
    if (tx.deletedAt) return false
    if (f.type && tx.type !== f.type) return false
    if (f.accountId && tx.accountId !== f.accountId && tx.toAccountId !== f.accountId) return false
    if (f.categoryId) {
      const c = tx.categoryId ? ctx.categories.get(tx.categoryId) : undefined
      if (!c || (c.id !== f.categoryId && c.parentId !== f.categoryId)) return false
    }
    if (f.tagId && !tx.tagIds.includes(f.tagId)) return false
    if (f.from !== undefined && tx.date < f.from) return false
    if (f.to !== undefined && tx.date >= f.to) return false
    if (f.minAmount !== undefined && tx.amount < f.minAmount) return false
    if (f.maxAmount !== undefined && tx.amount > f.maxAmount) return false
    if (needle) {
      const c = tx.categoryId ? ctx.categories.get(tx.categoryId) : undefined
      const parent = c?.parentId ? ctx.categories.get(c.parentId) : undefined
      const hay = [
        tx.note,
        c && ctx.categoryName(c),
        parent && ctx.categoryName(parent),
        ctx.accounts.get(tx.accountId)?.name,
        tx.toAccountId && ctx.accounts.get(tx.toAccountId)?.name,
        ...tx.tagIds.map((id) => ctx.tags.get(id)?.name),
        String(tx.amount / 100),
      ]
        .filter(Boolean)
        .join(' ')
        .toLocaleLowerCase()
      if (!hay.includes(needle)) return false
    }
    return true
  })
}
