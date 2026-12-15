import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../../shared/db/db'
import type { Debt, Loan, Recurring } from './types'

const EMPTY: never[] = []

export function useRecurring(): Recurring[] {
  return (
    useLiveQuery(async () => (await db.recurring.toArray()).filter((r) => !r.deletedAt)) ?? EMPTY
  )
}

export function useDebts(): Debt[] {
  return (
    useLiveQuery(async () =>
      (await db.debts.toArray()).filter((d) => !d.deletedAt).sort((a, b) => b.date - a.date),
    ) ?? EMPTY
  )
}

export function useLoans(): Loan[] {
  return (
    useLiveQuery(async () =>
      (await db.loans.toArray())
        .filter((l) => !l.deletedAt)
        .sort((a, b) => a.startDate - b.startDate),
    ) ?? EMPTY
  )
}
