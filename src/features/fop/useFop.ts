import { useMemo } from 'react'
import { useAccounts, useTransactions } from '../../shared/data/hooks'
import { useSetting } from '../../shared/db/settings'
import { useRates } from '../rates/useRates'
import { fopAccountIds, fopPlan, fopYear, toSetAside } from './calc'

/** Everything the ФОП screen (and the calendar / reminders) needs, recomputed live. */
export function useFop(now: number) {
  const s = useSetting('fop')
  const accounts = useAccounts()
  const txs = useTransactions()
  const { rates } = useRates()
  const year = new Date(now).getFullYear()
  // the day only: the figures don't need to change every render
  const dayKey = Math.floor(now / 86_400_000)

  return useMemo(() => {
    const ids = fopAccountIds(accounts)
    const plan = fopPlan({
      s,
      txs,
      fopAccounts: ids,
      rates,
      years: [year - 1, year, year + 1],
      now,
    })
    const thisYear = fopYear({ s, txs, fopAccounts: ids, rates, year })
    const open = plan.obligations.filter((o) => o.status !== 'paid' && o.status !== 'upcoming')
    return {
      s,
      accounts,
      txs,
      rates,
      fopIds: ids,
      plan,
      year: thisYear,
      open,
      setAside: toSetAside(open),
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- recomputed once a day is enough
  }, [s, accounts, txs, rates, year, dayKey])
}
