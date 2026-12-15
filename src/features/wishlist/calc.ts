import { startOfMonth, subMonths } from 'date-fns'
import type { Category, Transaction } from '../../shared/db/types'
import { countsInStats } from '../../shared/lib/tx'
import type { RatesToUAH } from '../../shared/lib/rates'
import { toUAH } from '../insights/insights'
import type { Wish } from './types'

export const COOLING_MS = 24 * 60 * 60 * 1000

/** 24-hour rule: wishes at or above the threshold must wait a day before "Buy" unlocks. */
export function coolingFor(priceUAH: number, threshold: number, now = Date.now()): number | null {
  return threshold > 0 && priceUAH >= threshold ? now + COOLING_MS : null
}

export const isCooling = (w: Pick<Wish, 'coolingUntil' | 'status'>, now = Date.now()) =>
  w.status === 'wish' && !!w.coolingUntil && w.coolingUntil > now

/** Average per month over the last 3 full months (UAH kopiyky) — income, or spending in some categories. */
export function avgMonthly(
  txs: Transaction[],
  rates: RatesToUAH | undefined,
  pick: (tx: Transaction) => boolean,
  now = Date.now(),
): number {
  const to = startOfMonth(now).getTime()
  const from = subMonths(to, 3).getTime()
  let sum = 0
  let first = Infinity
  for (const tx of txs) {
    if (tx.deletedAt || !countsInStats(tx)) continue
    first = Math.min(first, tx.date)
    if (tx.date >= from && tx.date < to && pick(tx)) sum += toUAH(tx, rates) ?? 0
  }
  if (first === Infinity || first >= to) return 0
  const months = Math.min(
    3,
    Math.max(1, Math.ceil((to - Math.max(first, from)) / (30.44 * 86_400_000))),
  )
  return Math.round(sum / months)
}

/** Entertainment-like categories (built-in "Розваги" and its sub-categories). */
export function funCategoryIds(
  categories: Pick<Category, 'id' | 'builtinKey' | 'parentId'>[],
): Set<string> {
  const roots = categories.filter((c) => c.builtinKey === 'entertainment').map((c) => c.id)
  return new Set([
    ...roots,
    ...categories.filter((c) => c.parentId && roots.includes(c.parentId)).map((c) => c.id),
  ])
}

/** "≈ 12 годин роботи", "35% місячних витрат на розваги" */
export function wishCost(priceUAH: number, hourRate: number, funPerMonth: number) {
  return {
    hours: hourRate > 0 ? priceUAH / hourRate : null,
    funShare: funPerMonth > 0 ? priceUAH / funPerMonth : null,
  }
}
