import { useLiveQuery } from 'dexie-react-hooks'
import { useCallback, useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { computeBalances } from '../../features/accounts/balances'
import { db } from '../db/db'
import type { Account, Category, Tag, Transaction } from '../db/types'

const EMPTY: never[] = []

/** Live list of accounts (not deleted), in user order. Archived included — filter in UI. */
export function useAccounts(): Account[] {
  return (
    useLiveQuery(async () =>
      (await db.accounts.orderBy('order').toArray()).filter((a) => !a.deletedAt),
    ) ?? EMPTY
  )
}

/** Live list of transactions (not deleted), newest first. */
export function useTransactions(): Transaction[] {
  return (
    useLiveQuery(async () =>
      (await db.transactions.orderBy('date').reverse().toArray()).filter((t) => !t.deletedAt),
    ) ?? EMPTY
  )
}

export function useCategories(): Category[] {
  return (
    useLiveQuery(async () =>
      (await db.categories.orderBy('order').toArray()).filter((c) => !c.deletedAt),
    ) ?? EMPTY
  )
}

export function useTags(): Tag[] {
  return (
    useLiveQuery(async () =>
      (await db.tags.orderBy('name').toArray()).filter((t) => !t.deletedAt),
    ) ?? EMPTY
  )
}

/** true once the first database read finished (to avoid flashing empty states). */
export function useDataReady(): boolean {
  return useLiveQuery(async () => (await db.accounts.count()) >= 0, [], false)
}

export function useBalances(accounts: Account[], transactions: Transaction[]) {
  return useMemo(() => computeBalances(accounts, transactions), [accounts, transactions])
}

/** Display name of a category: built-in ones are translated. */
export function useCategoryName(): (c: Category | undefined) => string {
  const { t } = useTranslation()
  return useCallback(
    (c) => {
      if (!c) return t('tx.noCategory')
      return c.builtinKey ? t(`categories.${c.builtinKey}` as 'categories.other', c.name) : c.name
    },
    [t],
  )
}
