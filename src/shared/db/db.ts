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

/**
 * Local database (IndexedDB via Dexie).
 *
 * MIGRATIONS: never edit an existing `version(n)` block after it has shipped.
 * To change the schema add `this.version(n + 1).stores({...}).upgrade(tx => ...)`.
 * Later phases add: recurring, goals, debts, splits, holdings, trades, wishlist, reminders.
 */
export class FinanceDB extends Dexie {
  accounts!: EntityTable<Account, 'id'>
  transactions!: EntityTable<Transaction, 'id'>
  categories!: EntityTable<Category, 'id'>
  tags!: EntityTable<Tag, 'id'>
  settings!: Table<SettingRow, string>
  ratesCache!: Table<RateCacheRow, string>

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

    // Keep sync metadata correct automatically on every write.
    for (const table of [this.accounts, this.transactions, this.categories, this.tags]) {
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
