import { format } from 'date-fns'
import type { FinanceDB } from '../../shared/db/db'
import type { Account, Category, Tag, Transaction } from '../../shared/db/types'
import type { Holding, NetWorthSnapshot } from '../savings/types'
import type { Debt, Loan, Recurring } from '../payments/types'
import type { Goal } from '../goals/types'
import type { Wish } from '../wishlist/types'
import { toMajor } from '../../shared/lib/money'

export const BACKUP_APP = 'finance-app'

export interface Backup {
  app: typeof BACKUP_APP
  schemaVersion: number
  exportedAt: number
  data: {
    accounts: Account[]
    transactions: Transaction[]
    categories: Category[]
    tags: Tag[]
    settings: { key: string; value: unknown; updatedAt: number }[]
    /** since schema v2 */
    holdings?: Holding[]
    snapshots?: NetWorthSnapshot[]
    /** since schema v3 */
    recurring?: Recurring[]
    debts?: Debt[]
    loans?: Loan[]
    /** since schema v4 */
    goals?: Goal[]
    /** since schema v5 */
    wishlist?: Wish[]
  }
}

export async function exportData(db: FinanceDB): Promise<Backup> {
  const [
    accounts,
    transactions,
    categories,
    tags,
    settings,
    holdings,
    snapshots,
    recurring,
    debts,
    loans,
    goals,
    wishlist,
  ] = await Promise.all([
    db.accounts.toArray(),
    db.transactions.toArray(),
    db.categories.toArray(),
    db.tags.toArray(),
    db.settings.toArray(),
    db.holdings.toArray(),
    db.snapshots.toArray(),
    db.recurring.toArray(),
    db.debts.toArray(),
    db.loans.toArray(),
    db.goals.toArray(),
    db.wishlist.toArray(),
  ])
  return {
    app: BACKUP_APP,
    schemaVersion: db.verno,
    exportedAt: Date.now(),
    // photos of receipts are not part of the JSON copy
    data: {
      accounts,
      transactions: transactions.map(({ receiptImage: _skip, ...t }) => t as Transaction),
      categories,
      tags,
      settings,
      holdings,
      snapshots,
      recurring,
      debts,
      loans,
      goals,
      wishlist,
    },
  }
}

export class BackupError extends Error {}

/** Checks that a parsed file really is our backup. Throws BackupError otherwise. */
export function validateBackup(obj: unknown, currentSchema: number): Backup {
  const b = obj as Partial<Backup>
  if (!b || typeof b !== 'object' || b.app !== BACKUP_APP) throw new BackupError('notOurs')
  if (typeof b.schemaVersion !== 'number' || b.schemaVersion > currentSchema)
    throw new BackupError('newerVersion')
  const d = b.data
  const arrays = ['accounts', 'transactions', 'categories', 'tags', 'settings'] as const
  if (!d || arrays.some((k) => !Array.isArray(d[k]))) throw new BackupError('broken')
  for (const k of ['accounts', 'transactions', 'categories', 'tags'] as const) {
    if (d[k].some((r) => typeof r?.id !== 'string')) throw new BackupError('broken')
  }
  return b as Backup
}

export const backupSummary = (b: Backup) => ({
  accounts: b.data.accounts.filter((a) => !a.deletedAt).length,
  holdings: (b.data.holdings ?? []).filter((h) => !h.deletedAt).length,
  transactions: b.data.transactions.filter((t) => !t.deletedAt).length,
  categories: b.data.categories.filter((c) => !c.deletedAt).length,
  exportedAt: b.exportedAt,
})

/** Replaces everything in the database with the backup contents (one atomic step). */
export async function importData(db: FinanceDB, b: Backup): Promise<void> {
  const tables = [
    db.accounts,
    db.transactions,
    db.categories,
    db.tags,
    db.settings,
    db.holdings,
    db.snapshots,
    db.recurring,
    db.debts,
    db.loans,
    db.goals,
    db.wishlist,
  ]
  await db.transaction('rw', tables, async () => {
    await Promise.all(tables.map((t) => t.clear()))
    await db.holdings.bulkPut(b.data.holdings ?? [])
    await db.snapshots.bulkPut(b.data.snapshots ?? [])
    await db.recurring.bulkPut(b.data.recurring ?? [])
    await db.debts.bulkPut(b.data.debts ?? [])
    await db.loans.bulkPut(b.data.loans ?? [])
    await db.goals.bulkPut(b.data.goals ?? [])
    await db.wishlist.bulkPut(b.data.wishlist ?? [])
    await db.accounts.bulkPut(b.data.accounts)
    await db.transactions.bulkPut(b.data.transactions)
    await db.categories.bulkPut(b.data.categories)
    await db.tags.bulkPut(b.data.tags)
    await db.settings.bulkPut(b.data.settings)
  })
}

/** Deletes all user data (categories get re-created on next start). */
export async function clearAll(db: FinanceDB): Promise<void> {
  const tables = [
    db.accounts,
    db.transactions,
    db.categories,
    db.tags,
    db.settings,
    db.holdings,
    db.snapshots,
    db.recurring,
    db.debts,
    db.loans,
    db.goals,
    db.wishlist,
  ]
  await db.transaction('rw', tables, async () => {
    await Promise.all(tables.map((t) => t.clear()))
  })
}

const csvCell = (v: string | number) => {
  const s = String(v)
  return /[;"\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

export interface CsvLabels {
  header: string[]
  type: Record<Transaction['type'], string>
  categoryName: (c: Category) => string
}

/**
 * CSV for Excel / Google Sheets: ";" separator, decimal comma, UTF-8 BOM
 * so Cyrillic opens correctly in Excel.
 */
export function transactionsToCsv(
  txs: Transaction[],
  accounts: Account[],
  categories: Category[],
  tags: Tag[],
  labels: CsvLabels,
): string {
  const acc = new Map(accounts.map((a) => [a.id, a.name]))
  const cat = new Map(categories.map((c) => [c.id, c]))
  const tag = new Map(tags.map((t) => [t.id, t.name]))
  const rows = txs
    .filter((t) => !t.deletedAt)
    .sort((a, b) => b.date - a.date)
    .map((t) => {
      const c = t.categoryId ? cat.get(t.categoryId) : undefined
      const parent = c?.parentId ? cat.get(c.parentId) : undefined
      const signed = t.type === 'expense' ? -t.amount : t.amount
      return [
        format(t.date, 'yyyy-MM-dd HH:mm'),
        labels.type[t.type],
        acc.get(t.accountId) ?? '',
        t.toAccountId ? (acc.get(t.toAccountId) ?? '') : '',
        parent ? labels.categoryName(parent) : c ? labels.categoryName(c) : '',
        parent && c ? labels.categoryName(c) : '',
        String(toMajor(signed, t.currency)).replace('.', ','),
        t.currency,
        t.toAmount !== undefined ? String(toMajor(t.toAmount, t.currency)).replace('.', ',') : '',
        t.tagIds.map((id) => tag.get(id) ?? '').join(', '),
        t.note,
      ]
        .map(csvCell)
        .join(';')
    })
  return '﻿' + [labels.header.map(csvCell).join(';'), ...rows].join('\r\n')
}

export function downloadFile(name: string, content: string, mime: string): void {
  const url = URL.createObjectURL(new Blob([content], { type: mime }))
  const a = document.createElement('a')
  a.href = url
  a.download = name
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export const backupFileName = (prefix = 'finance-backup') =>
  `${prefix}-${format(Date.now(), 'yyyy-MM-dd_HH-mm')}.json`
