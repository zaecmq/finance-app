import { differenceInCalendarMonths, startOfMonth, subMonths } from 'date-fns'
import type { Transaction } from '../../shared/db/types'
import { countsInStats } from '../../shared/lib/tx'
import type { RatesToUAH } from '../../shared/lib/rates'
import { toUAH } from '../insights/insights'

/**
 * Average spending per month (UAH kopiyky) over the last `months` full calendar months.
 * Months before the first operation are not counted; with no full month yet — this month so far.
 */
export function avgMonthlySpending(
  txs: Transaction[],
  rates: RatesToUAH | undefined,
  now = Date.now(),
  months = 3,
): number {
  const thisMonth = startOfMonth(now).getTime()
  const from = subMonths(thisMonth, months).getTime()
  let first = Infinity
  let sum = 0
  let current = 0
  for (const tx of txs) {
    if (tx.deletedAt || tx.type !== 'expense' || !countsInStats(tx)) continue
    first = Math.min(first, tx.date)
    const v = toUAH(tx, rates) ?? 0
    if (tx.date >= from && tx.date < thisMonth) sum += v
    else if (tx.date >= thisMonth && tx.date <= now) current += v
  }
  if (first === Infinity) return 0
  const full = Math.min(
    months,
    Math.max(0, differenceInCalendarMonths(thisMonth, startOfMonth(first))),
  )
  return full > 0 ? Math.round(sum / full) : current
}

export interface GoalProgress {
  saved: number
  target: number
  left: number
  pct: number
  /** months left until the deadline (at least 1), if there is one */
  monthsLeft?: number
  /** how much to put aside per month to make it in time */
  perMonth?: number
  done: boolean
}

export function goalProgress(
  saved: number,
  target: number,
  deadline?: number | null,
  now = Date.now(),
): GoalProgress {
  const left = Math.max(0, target - saved)
  const pct = target > 0 ? Math.min(1, saved / target) : 0
  const out: GoalProgress = { saved, target, left, pct, done: target > 0 && saved >= target }
  if (deadline) {
    const monthsLeft = Math.max(
      1,
      differenceInCalendarMonths(deadline, now) +
        (new Date(deadline).getDate() >= new Date(now).getDate() ? 0 : -1) +
        1,
    )
    out.monthsLeft = monthsLeft
    out.perMonth = Math.ceil(left / monthsLeft)
  }
  return out
}
