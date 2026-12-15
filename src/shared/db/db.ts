import Dexie, { type EntityTable, type Table } from 'dexie'
import { newId } from '../lib/id'
import type {
  Account,
  BaseEntity,
  Category,
  RateCacheRow,
  SettingRow,
  Tag,
  Transaction,
} from './types'
import type { Holding, NetWorthSnapshot } from '../../features/savings/types'
import type { Debt, Loan, Recurring } from '../../features/payments/types'
import type { Goal } from '../../features/goals/types'
import type { Wish } from '../../features/wishlist/types'

/**
 * Local database (IndexedDB via Dexie).
 *
 * MIGRATIONS: never edit an existing `version(n)` block after it has shipped.
 * To change the schema add `this.version(n + 1).stores({...}).upgrade(tx => ...)`.
 * v2 adds holdings + snapshots, v3 recurring + debts + loans. Later: goals, splits, trades, wishlist.
 */
export class FinanceDB extends Dexie {
  accounts!: EntityTable<Account, 'id'>
  transactions!: EntityTable<Transaction, 'id'>
  categories!: EntityTable<Category, 'id'>
  tags!: EntityTable<Tag, 'id'>
  settings!: Table<SettingRow, string>
  ratesCache!: Table<RateCacheRow, string>
  holdings!: EntityTable<Holding, 'id'>
  snapshots!: Table<NetWorthSnapshot, string>
  recurring!: EntityTable<Recurring, 'id'>
  debts!: EntityTable<Debt, 'id'>
  loans!: EntityTable<Loan, 'id'>
  goals!: EntityTable<Goal, 'id'>
  wishlist!: EntityTable<Wish, 'id'>

  constructor(name = 'finance-app') {
    super(name)

    this.version(1).stores({
      accounts: 'id, type, currency, order, updatedAt, deletedAt',
      transactions:
        'id, type, accountId, toAccountId, categoryId, date, *tagIds, externalId, splitId, updatedAt, deletedAt, [accountId+date]',
      categories: 'id, kind, parentId, order, builtinKey, updatedAt, deletedAt',
      tags: 'id, name, updatedAt, deletedAt',
      settings: 'key',
      ratesCache: 'key, fetchedAt',
    })

    // v2 (Phase 3): savings & investments, daily net-worth snapshots
    this.version(2).stores({
      holdings: 'id, kind, order, updatedAt, deletedAt',
      snapshots: 'date',
    })

    // v3 (Phase 2): regular payments, personal debts, credits & installments
    this.version(3).stores({
      transactions:
        'id, type, accountId, toAccountId, categoryId, date, *tagIds, externalId, splitId, recurringId, debtId, loanId, updatedAt, deletedAt, [accountId+date]',
      recurring: 'id, active, updatedAt, deletedAt',
      debts: 'id, direction, updatedAt, deletedAt',
      loans: 'id, kind, updatedAt, deletedAt',
    })

    // v4 (Phase 2b): savings goals and the emergency fund
    this.version(4).stores({
      goals: 'id, kind, updatedAt, deletedAt',
    })

    // v5 (Phase 4): wishlist with the 24-hour rule
    this.version(5).stores({
      wishlist: 'id, status, updatedAt, deletedAt',
    })

    // Keep sync metadata correct automatically on every write.
    for (const table of [
      this.accounts,
      this.transactions,
      this.categories,
      this.tags,
      this.holdings,
      this.recurring,
      this.debts,
      this.loans,
      this.goals,
      this.wishlist,
    ] as Table<BaseEntity, string>[]) {
      table.hook('creating', (_pk, obj: BaseEntity) => {
        const now = Date.now()
        obj.id ??= newId()
        obj.createdAt ??= now
        obj.updatedAt ??= now
        obj.deletedAt ??= null
      })
      table.hook('updating', (mods) => {
        if ('updatedAt' in (mods as object)) return undefined
        return { updatedAt: Date.now() }
      })
    }
  }
}

export const db = new FinanceDB()

/** Shape for creating a record: metadata is filled in by the hooks. */
export type NewEntity<T extends BaseEntity> = Omit<T, keyof BaseEntity> & Partial<BaseEntity>

/** Soft delete: the record stays (for future sync) but is hidden everywhere. */
export async function softDelete(table: Table<BaseEntity, string>, id: string): Promise<void> {
  await table.update(id, { deletedAt: Date.now() })
}

export const notDeleted = <T extends BaseEntity>(row: T): boolean => !row.deletedAt
