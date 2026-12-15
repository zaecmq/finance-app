import { countsInStats, statAmount } from '../../shared/lib/tx'
import { eachDayOfInterval, isWeekend } from 'date-fns'
import type { Category, Transaction } from '../../shared/db/types'
import { daysElapsed, inPeriod, previousPeriod, type Period } from '../../shared/lib/period'
import { rateOf, type RatesToUAH } from '../../shared/lib/rates'
import { decimalsOf } from '../../shared/lib/money'

/** Minor units of the transaction currency → UAH kopiyky, using its own rate snapshot first. */
function minorToUAH(minor: number, tx: Transaction, rates: RatesToUAH | undefined): number | null {
  if (tx.currency === 'UAH') return minor
  const rate = tx.fxRate ?? rateOf(tx.currency, rates)
  if (!rate) return null
  return Math.round((minor / 10 ** decimalsOf(tx.currency)) * rate * 100)
}

/** What a transaction counts for in statistics, in UAH kopiyky (shared expense → only my part). */
export function toUAH(tx: Transaction, rates: RatesToUAH | undefined): number | null {
  return minorToUAH(statAmount(tx), tx, rates)
}

export interface CategorySum {
  categoryId: string | null
  sum: number
  share: number
}

export interface Insights {
  spent: number
  spentPrev: number
  income: number
  avgPerDay: number
  /** forecast of spending for the whole period at the current pace */
  projected: number
  biggest: Transaction | null
  biggestUAH: number
  top: CategorySum[]
  weekendAvg: number
  weekdayAvg: number
  /** category whose spending grew the most vs previous period */
  growth: { categoryId: string | null; current: number; previous: number; pct: number } | null
  count: number
  /** cashback earned on expenses in the period (UAH kopiyky) */
  cashback: number
}

/** Top-level category id (subcategories are counted in their parent). */
function rootOf(id: string | undefined, cats: Map<string, Category>): string | null {
  if (!id) return null
  const c = cats.get(id)
  return c?.parentId && cats.has(c.parentId) ? c.parentId : (id ?? null)
}

function sumByCategory(txs: { tx: Transaction; uah: number }[], cats: Map<string, Category>) {
  const m = new Map<string | null, number>()
  for (const { tx, uah } of txs) {
    const k = rootOf(tx.categoryId, cats)
    m.set(k, (m.get(k) ?? 0) + uah)
  }
  return m
}

export function computeInsights(
  transactions: Transaction[],
  categories: Category[],
  rates: RatesToUAH | undefined,
  period: Period,
  now: Date,
): Insights {
  const cats = new Map(categories.map((c) => [c.id, c]))
  const prev = previousPeriod(period)
  const cur: { tx: Transaction; uah: number }[] = []
  const old: { tx: Transaction; uah: number }[] = []
  let income = 0
  let cashback = 0

  for (const tx of transactions) {
    if (tx.deletedAt || !countsInStats(tx)) continue
    const uah = toUAH(tx, rates)
    if (uah === null) continue
    if (inPeriod(tx.date, period)) {
      if (tx.cashback) cashback += minorToUAH(tx.cashback, tx, rates) ?? 0
      if (tx.type === 'expense') cur.push({ tx, uah })
      else income += uah
    } else if (tx.type === 'expense' && inPeriod(tx.date, prev)) {
      old.push({ tx, uah })
    }
  }

  const spent = cur.reduce((s, x) => s + x.uah, 0)
  const spentPrev = old.reduce((s, x) => s + x.uah, 0)
  const elapsed = daysElapsed(period, now)
  const totalDays = Math.round((period.end.getTime() - period.start.getTime()) / 86_400_000)
  const avgPerDay = Math.round(spent / elapsed)

  let biggest: { tx: Transaction; uah: number } | null = null
  for (const x of cur) if (!biggest || x.uah > biggest.uah) biggest = x

  const byCat = sumByCategory(cur, cats)
  const top = [...byCat.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([categoryId, sum]) => ({ categoryId, sum, share: spent ? sum / spent : 0 }))

  // weekends vs weekdays, averaged per day that has passed
  const lastDay = new Date(Math.min(now.getTime(), period.end.getTime() - 1))
  const days =
    lastDay >= period.start ? eachDayOfInterval({ start: period.start, end: lastDay }) : []
  const weekendDays = days.filter((d) => isWeekend(d)).length
  const weekdayDays = days.length - weekendDays
  let weekendSum = 0
  let weekdaySum = 0
  for (const x of cur) {
    if (isWeekend(new Date(x.tx.date))) weekendSum += x.uah
    else weekdaySum += x.uah
  }

  // biggest growth vs previous period (ignore tiny categories)
  const prevByCat = sumByCategory(old, cats)
  let growth: Insights['growth'] = null
  for (const [categoryId, current] of byCat) {
    const previous = prevByCat.get(categoryId) ?? 0
    if (previous < 10000 || current < 10000) continue // < 100 ₴ is noise
    const pct = (current - previous) / previous
    if (pct > 0.1 && (!growth || pct > growth.pct)) growth = { categoryId, current, previous, pct }
  }

  return {
    spent,
    spentPrev,
    income,
    avgPerDay,
    projected: Math.round((spent / elapsed) * totalDays),
    biggest: biggest?.tx ?? null,
    biggestUAH: biggest?.uah ?? 0,
    top,
    weekendAvg: weekendDays ? Math.round(weekendSum / weekendDays) : 0,
    weekdayAvg: weekdayDays ? Math.round(weekdaySum / weekdayDays) : 0,
    growth,
    count: cur.length,
    cashback,
  }
}
