import { format } from 'date-fns'
import { useEffect, useState } from 'react'
import { useAccounts, useBalances, useDataReady, useTransactions } from '../../shared/data/hooks'
import { db } from '../../shared/db/db'
import { totalIn } from '../accounts/balances'
import { useRates } from '../rates/useRates'
import { savingsTotals, useHoldingStates } from './hooks'
import { liabilities } from '../payments/calc'
import { useDebts, useLoans } from '../payments/hooks'

/**
 * Saves one net-worth snapshot per day (accounts + savings, in UAH) so that
 * Analytics can draw net worth over time. Today's row is updated as things change.
 */
export function useNetWorthSnapshot(): void {
  const ready = useDataReady()
  const [now] = useState(() => Date.now())
  const accounts = useAccounts()
  const balances = useBalances(accounts, useTransactions())
  const { items } = useHoldingStates(now)
  const { rates } = useRates()

  const acc = totalIn('UAH', accounts, balances, rates)
  const sav = savingsTotals(items, 'UAH', rates)
  const accounts0 = Math.round(acc.total)
  const savings0 = Math.round(sav.value)
  const lia = liabilities(useLoans(), useDebts(), rates)
  const debts0 = Math.round(lia.owe - lia.owed)

  useEffect(() => {
    if (!ready || !rates) return
    if (accounts.length === 0 && items.length === 0) return
    const id = setTimeout(() => {
      const date = format(Date.now(), 'yyyy-MM-dd')
      void db.snapshots.get(date).then((old) => {
        const netWorth = accounts0 + savings0 - debts0
        if (old && old.netWorth === netWorth) return
        return db.snapshots.put({
          date,
          netWorth,
          accounts: accounts0,
          savings: savings0,
          debts: debts0,
          updatedAt: Date.now(),
        })
      })
    }, 3000) // let prices settle first
    return () => clearTimeout(id)
  }, [ready, rates, accounts.length, items.length, accounts0, savings0, debts0])
}
