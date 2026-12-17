import { periodContaining } from '../../shared/lib/period'
import {
  addDays,
  addMonths,
  differenceInCalendarDays,
  endOfMonth,
  startOfDay,
  startOfMonth,
  subDays,
} from 'date-fns'
import type { Account, Category, Transaction } from '../../shared/db/types'
import { convert, type RatesToUAH } from '../../shared/lib/rates'
import { countsInStats } from '../../shared/lib/tx'
import { toUAH } from '../insights/insights'
import { dueOccurrences, loanState, occurrence } from '../payments/calc'
import type { Debt, Loan, Recurring } from '../payments/types'

const live = (tx: Transaction) => !tx.deletedAt

/* ======================= Categories ======================= */

export interface CategorySlice {
  /** top-level category id, or null for "no category" */
  id: string | null
  value: number
  share: number
  /** sub-categories inside it */
  subs: { id: string; value: number }[]
}

/**
 * Spending (or income) by top-level category in [from, to), UAH kopiyky, biggest first.
 * Sub-categories roll up into their parent. Shared expenses count only my part, debts not at all.
 */
export function byCategory(
  txs: Transaction[],
  categories: Pick<Category, 'id' | 'parentId'>[],
  rates: RatesToUAH | undefined,
  from: number,
  to: number,
  kind: 'expense' | 'income' = 'expense',
): { total: number; slices: CategorySlice[] } {
  const parentOf = new Map(categories.map((c) => [c.id, c.parentId ?? null]))
  const map = new Map<string | null, CategorySlice>()
  let total = 0
  for (const tx of txs) {
    if (!live(tx) || tx.type !== kind || !countsInStats(tx) || tx.date < from || tx.date >= to)
      continue
    const v = toUAH(tx, rates)
    if (!v) continue
    const cat = tx.categoryId && parentOf.has(tx.categoryId) ? tx.categoryId : null
    const top = cat ? (parentOf.get(cat) ?? cat) : null
    let s = map.get(top)
    if (!s) map.set(top, (s = { id: top, value: 0, share: 0, subs: [] }))
    s.value += v
    if (cat && cat !== top) {
      const sub = s.subs.find((x) => x.id === cat)
      if (sub) sub.value += v
      else s.subs.push({ id: cat, value: v })
    }
    total += v
  }
  const slices = [...map.values()]
    .map((s) => ({
      ...s,
      share: total ? s.value / total : 0,
      subs: s.subs.sort((a, b) => b.value - a.value),
    }))
    .sort((a, b) => b.value - a.value)
  return { total, slices }
}

/** At most `max` slices for a ring: the rest folds into one "other" slice (id "__rest"). */
export function foldSlices(slices: CategorySlice[], max = 6): CategorySlice[] {
  if (slices.length <= max) return slices
  const head = slices.slice(0, max - 1)
  const rest = slices.slice(max - 1)
  const value = rest.reduce((s, x) => s + x.value, 0)
  const share = rest.reduce((s, x) => s + x.share, 0)
  return [...head, { id: '__rest', value, share, subs: [] }]
}

/* ======================= Months ======================= */

export interface MonthPoint {
  /** start of the month (ms) */
  month: number
  income: number
  expense: number
  net: number
}

/** Income and spending per calendar month, the last `count` months including the current one. */
export function monthly(
  txs: Transaction[],
  rates: RatesToUAH | undefined,
  count: number,
  now = Date.now(),
  /** financial month starts on this day (1 = calendar months) */
  startDay = 1,
): MonthPoint[] {
  const first = addMonths(periodContaining(new Date(now), startDay).start, -(count - 1)).getTime()
  const points: MonthPoint[] = Array.from({ length: count }, (_, i) => ({
    month: addMonths(first, i).getTime(),
    income: 0,
    expense: 0,
    net: 0,
  }))
  for (const tx of txs) {
    if (!live(tx) || !countsInStats(tx) || tx.date < first || tx.date > now) continue
    const start = periodContaining(new Date(tx.date), startDay).start
    const i =
      (start.getFullYear() - new Date(first).getFullYear()) * 12 +
      start.getMonth() -
      new Date(first).getMonth()
    const p = points[i]
    if (!p) continue
    const v = toUAH(tx, rates) ?? 0
    if (tx.type === 'expense') p.expense += v
    else if (tx.type === 'income') p.income += v
  }
  for (const p of points) p.net = p.income - p.expense
  return points
}

/* ======================= Balance over time ======================= */

/**
 * Total of the accounts counted in the balance, day by day from `from` to today (UAH kopiyky).
 * Built backwards from today's total, so the last point always equals the balance on Home.
 */
export function balanceHistory(
  accounts: Pick<Account, 'id' | 'currency' | 'includeInTotal' | 'archived' | 'deletedAt'>[],
  currentTotal: number,
  txs: Transaction[],
  rates: RatesToUAH | undefined,
  from: number,
  now = Date.now(),
): { date: number; value: number }[] {
  const counted = new Map(
    accounts.filter((a) => !a.deletedAt && !a.archived && a.includeInTotal).map((a) => [a.id, a]),
  )
  const start = startOfDay(from).getTime()
  const days = Math.max(0, differenceInCalendarDays(now, start))
  // effect of each day's operations on the total
  const delta = new Array<number>(days + 1).fill(0)
  for (const tx of txs) {
    if (!live(tx) || tx.date > now) continue
    const i = differenceInCalendarDays(tx.date, start)
    if (i < 0) continue
    let v = 0
    const acc = counted.get(tx.accountId)
    if (acc) {
      const amt = convert(tx.amount, tx.currency, 'UAH', rates) ?? 0
      v += tx.type === 'income' ? amt : -amt
    }
    if (tx.type === 'transfer' && tx.toAccountId) {
      const to = counted.get(tx.toAccountId)
      if (to) v += convert(tx.toAmount ?? tx.amount, to.currency, 'UAH', rates) ?? 0
    }
    delta[Math.min(i, days)]! += v
  }
  const out: { date: number; value: number }[] = []
  let value = currentTotal
  for (let i = days; i >= 0; i--) {
    out.push({ date: addDays(start, i).getTime(), value: Math.round(value) })
    value -= delta[i]!
  }
  return out.reverse()
}

/* ======================= Forecast ======================= */

export interface Forecast {
  now: number
  /** regular payments still to come this month (not yet done) */
  regular: number
  /** credit / installment payments due this month and not paid */
  loans: number
  /** regular incomes still to come this month */
  income: number
  /** everyday spending per day (last 30 days, without regular payments and loans) */
  perDay: number
  daysLeft: number
  everyday: number
  result: number
}

/**
 * Balance at the end of the month = now − regular payments − loan payments
 * − everyday spending × days left + expected regular income. All in UAH kopiyky.
 */
export function forecastMonthEnd(p: {
  balance: number
  txs: Transaction[]
  recurring: Recurring[]
  loans: Loan[]
  rates: RatesToUAH | undefined
  now?: number
  /** financial month starts on this day (1 = calendar month) */
  startDay?: number
}): Forecast {
  const now = p.now ?? Date.now()
  // last moment of the current (financial) month
  const end = periodContaining(new Date(now), p.startDay ?? 1).end.getTime() - 1
  let regular = 0
  let income = 0
  for (const r of p.recurring) {
    if (r.deletedAt || !r.active) continue
    const n = dueOccurrences(r, end, 62).length
    const v = (convert(r.amount, r.currency, 'UAH', p.rates) ?? 0) * n
    if (r.type === 'expense') regular += v
    else income += v
  }
  let loans = 0
  for (const l of p.loans) {
    if (l.deletedAt || l.closedAt) continue
    const paid = new Set(l.paid.map((x) => x.n))
    for (const row of loanState(l, now).schedule)
      if (!paid.has(row.n) && row.date <= end)
        loans += convert(row.payment, l.currency, 'UAH', p.rates) ?? 0
  }
  // everyday spending: last 30 days, without what is already planned above
  const since = subDays(startOfDay(now), 30).getTime()
  let spent = 0
  let first = Infinity
  for (const tx of p.txs) {
    if (!live(tx) || tx.type !== 'expense' || !countsInStats(tx)) continue
    first = Math.min(first, tx.date)
    if (tx.date < since || tx.date > now || tx.recurringId || tx.loanId) continue
    spent += toUAH(tx, p.rates) ?? 0
  }
  // a new user with a week of data: divide by the days we actually have
  const span =
    first === Infinity ? 30 : Math.min(30, Math.max(1, differenceInCalendarDays(now, first) + 1))
  const perDay = Math.round(spent / span)
  const daysLeft = differenceInCalendarDays(end, now)
  const everyday = perDay * daysLeft
  return {
    now: p.balance,
    regular: Math.round(regular),
    loans: Math.round(loans),
    income: Math.round(income),
    perDay,
    daysLeft,
    everyday,
    result: Math.round(p.balance - regular - loans - everyday + income),
  }
}

/* ======================= Calendar ======================= */

export type PlanItem =
  | {
      kind: 'recurring'
      date: number
      amount: number
      currency: string
      title: string
      income: boolean
      icon: string
      color: string
      id: string
    }
  | {
      kind: 'loan'
      date: number
      amount: number
      currency: string
      title: string
      n: number
      id: string
      icon: string
      color: string
    }
  | {
      kind: 'debt'
      date: number
      amount: number
      currency: string
      title: string
      income: boolean
      id: string
    }
  | { kind: 'savings'; date: number; amount: number; currency: string; title: string; id: string }
  /** a sole trader's tax payment (amount > 0) or declaration (amount 0) */
  | { kind: 'fop'; date: number; amount: number; currency: string; title: string; id: string }

export interface CalendarDay {
  date: number
  expense: number
  income: number
  plans: PlanItem[]
}

/** One month: what was spent / earned each day and what is planned (payments, coupons, payouts). */
export function calendarMonth(p: {
  month: number
  txs: Transaction[]
  rates: RatesToUAH | undefined
  recurring: Recurring[]
  loans: Loan[]
  debts: Debt[]
  payouts: { holdingId: string; date: number; amount: number; currency: string; title: string }[]
  /** ФОП taxes and declarations still ahead */
  fop?: { id: string; date: number; amount: number; title: string }[]
  now?: number
}): CalendarDay[] {
  const now = p.now ?? Date.now()
  const start = startOfMonth(p.month).getTime()
  const end = endOfMonth(p.month).getTime()
  const n = differenceInCalendarDays(end, start) + 1
  const days: CalendarDay[] = Array.from({ length: n }, (_, i) => ({
    date: addDays(start, i).getTime(),
    expense: 0,
    income: 0,
    plans: [],
  }))
  const at = (ms: number) =>
    ms >= start && ms <= end ? days[differenceInCalendarDays(ms, start)] : undefined

  for (const tx of p.txs) {
    if (!live(tx) || !countsInStats(tx)) continue
    const d = at(tx.date)
    if (!d) continue
    const v = toUAH(tx, p.rates) ?? 0
    if (tx.type === 'expense') d.expense += v
    else d.income += v
  }
  const today = startOfDay(now).getTime()
  for (const r of p.recurring) {
    if (r.deletedAt || !r.active) continue
    for (let k = r.done; k < r.done + 400; k++) {
      const date = occurrence(r, k)
      if (date > end || (r.endDate && date > r.endDate)) break
      if (date < start) continue
      at(date)?.plans.push({
        kind: 'recurring',
        date,
        amount: r.amount,
        currency: r.currency,
        title: r.name,
        income: r.type === 'income',
        icon: r.icon,
        color: r.color,
        id: r.id,
      })
    }
  }
  for (const l of p.loans) {
    if (l.deletedAt || l.closedAt) continue
    const paid = new Set(l.paid.map((x) => x.n))
    for (const row of loanState(l, now).schedule)
      if (!paid.has(row.n))
        at(row.date)?.plans.push({
          kind: 'loan',
          date: row.date,
          amount: row.payment,
          currency: l.currency,
          title: l.name,
          n: row.n,
          id: l.id,
          icon: l.icon,
          color: l.color,
        })
  }
  for (const d of p.debts) {
    if (d.deletedAt || d.closedAt || !d.dueDate) continue
    const left = d.amount - d.payments.reduce((s, x) => s + x.amount, 0)
    at(d.dueDate)?.plans.push({
      kind: 'debt',
      date: d.dueDate,
      amount: left,
      currency: d.currency,
      title: d.person,
      income: d.direction === 'owed_to_me',
      id: d.id,
    })
  }
  for (const f of p.fop ?? []) at(f.date)?.plans.push({ kind: 'fop', currency: 'UAH', ...f })
  for (const e of p.payouts) {
    if (e.date < today) continue
    at(e.date)?.plans.push({
      kind: 'savings',
      date: e.date,
      amount: e.amount,
      currency: e.currency,
      title: e.title,
      id: e.holdingId,
    })
  }
  return days
}
