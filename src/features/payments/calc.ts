import { addDays, addMonths, addWeeks, addYears, endOfDay, startOfDay } from 'date-fns'
import type { RatesToUAH } from '../../shared/lib/rates'
import { convert } from '../../shared/lib/rates'
import type { Debt, Freq, Loan, Recurring } from './types'

/* ======================= Regular payments ======================= */

const ADD: Record<Freq, (d: number, n: number) => Date> = {
  day: addDays,
  week: addWeeks,
  month: addMonths,
  year: addYears,
}

/** Date of the k-th occurrence (0-based), always counted from the start date. */
export const occurrence = (r: Pick<Recurring, 'startDate' | 'freq' | 'every'>, k: number) =>
  ADD[r.freq](r.startDate, k * Math.max(1, r.every)).getTime()

/** Next occurrence that is not done yet, or null when the series is over. */
export function nextOccurrence(r: Recurring): number | null {
  const d = occurrence(r, r.done)
  if (r.endDate && d > endOfDay(r.endDate).getTime()) return null
  return d
}

/** How many times per month on average (for "per month in total"). */
export function perMonth(r: Pick<Recurring, 'freq' | 'every'>): number {
  const n = Math.max(1, r.every)
  switch (r.freq) {
    case 'day':
      return 365 / 12 / n
    case 'week':
      return 52 / 12 / n
    case 'month':
      return 1 / n
    case 'year':
      return 1 / 12 / n
  }
}

/** Occurrences that are already due (≤ until), at most `limit`. */
export function dueOccurrences(r: Recurring, until: number, limit = 24): number[] {
  if (!r.active) return []
  const out: number[] = []
  for (let k = r.done; out.length < limit; k++) {
    const d = occurrence(r, k)
    if (d > until) break
    if (r.endDate && d > endOfDay(r.endDate).getTime()) break
    out.push(d)
  }
  return out
}

export function monthlyTotals(list: Recurring[], rates: RatesToUAH | undefined, to = 'UAH') {
  let expense = 0
  let income = 0
  for (const r of list) {
    if (!r.active || r.deletedAt || nextOccurrence(r) === null) continue
    const v = convert(Math.round(r.amount * perMonth(r)), r.currency, to, rates) ?? 0
    if (r.type === 'expense') expense += v
    else income += v
  }
  return { expense, income }
}

/* ======================= Debts ======================= */

export function debtPaid(d: Debt): number {
  return d.payments.reduce((s, p) => s + p.amount, 0)
}

export function debtLeft(d: Debt): number {
  return Math.max(0, d.amount - debtPaid(d))
}

/* ======================= Credits & installments ======================= */

export interface ScheduleRow {
  n: number
  date: number
  /** total to pay this month */
  payment: number
  principal: number
  interest: number
  fee: number
  /** debt body left after this payment */
  left: number
}

/** Monthly payment for an annuity (equal payments). */
export function annuityPayment(principal: number, ratePct: number, count: number): number {
  const r = ratePct / 100 / 12
  if (count <= 0) return 0
  if (r === 0) return Math.ceil(principal / count)
  return Math.round((principal * r) / (1 - (1 + r) ** -count))
}

/**
 * Full payment schedule. Interest is counted monthly (rate / 12) on the body that is left —
 * the usual way banks show it; real bank numbers may differ by a few kopiyky.
 */
export function loanSchedule(l: Loan): ScheduleRow[] {
  const rows: ScheduleRow[] = []
  const r = l.rate / 100 / 12
  const count = Math.max(1, Math.round(l.count))
  const fee = Math.round((l.principal * l.monthlyFeePct) / 100)
  const annuity = annuityPayment(l.principal, l.rate, count)
  const equalBody = Math.floor(l.principal / count)
  let left = l.principal
  for (let n = 1; n <= count && (left > 0 || n === 1); n++) {
    const interest = Math.round(left * r)
    let principal: number
    if (l.method === 'annuity') principal = annuity - interest
    else if (l.method === 'fixed') principal = Math.max(0, (l.fixedPayment ?? 0) - interest - fee)
    else principal = equalBody
    if (n === count || principal > left) principal = left
    left -= principal
    rows.push({
      n,
      date: addMonths(l.firstPayment, n - 1).getTime(),
      payment: principal + interest + fee,
      principal,
      interest,
      fee,
      left,
    })
  }
  return rows
}

export interface LoanState {
  schedule: ScheduleRow[]
  paidCount: number
  paidTotal: number
  /** body of the debt still to repay */
  left: number
  /** everything still to pay (body + interest + fees) */
  toPay: number
  next?: ScheduleRow
  overdue: boolean
  /** total cost above the amount borrowed */
  overpay: number
  payoff: number
  monthly: number
  done: boolean
}

export function loanState(l: Loan, now = Date.now()): LoanState {
  const schedule = loanSchedule(l)
  const paidSet = new Set(l.paid.map((p) => p.n))
  const paidTotal = l.paid.reduce((s, p) => s + p.amount, 0)
  const unpaid = schedule.filter((s) => !paidSet.has(s.n))
  const bodyPaid = schedule.filter((s) => paidSet.has(s.n)).reduce((s, x) => s + x.principal, 0)
  const next = unpaid[0]
  const total = schedule.reduce((s, x) => s + x.payment, 0) + l.oneTimeFee
  return {
    schedule,
    paidCount: paidSet.size,
    paidTotal,
    left: Math.max(0, l.principal - bodyPaid),
    toPay: unpaid.reduce((s, x) => s + x.payment, 0),
    next,
    overdue: !!next && next.date < startOfDay(now).getTime(),
    overpay: total - l.principal,
    payoff: schedule[schedule.length - 1]?.date ?? l.firstPayment,
    monthly: next?.payment ?? schedule[0]?.payment ?? 0,
    done: unpaid.length === 0 || !!l.closedAt,
  }
}

/* ======================= Liabilities for net worth ======================= */

/** What I owe (loans + debts) minus what others owe me, in `to` currency minor units. */
export function liabilities(
  loans: Loan[],
  debts: Debt[],
  rates: RatesToUAH | undefined,
  to = 'UAH',
): { owe: number; owed: number } {
  let owe = 0
  let owed = 0
  for (const l of loans) {
    if (l.deletedAt || l.closedAt) continue
    owe += convert(loanState(l).left, l.currency, to, rates) ?? 0
  }
  for (const d of debts) {
    if (d.deletedAt || d.closedAt) continue
    const v = convert(debtLeft(d), d.currency, to, rates) ?? 0
    if (d.direction === 'i_owe') owe += v
    else owed += v
  }
  return { owe, owed }
}

/* ======================= Upcoming ======================= */

export type UpcomingItem =
  | {
      kind: 'recurring'
      id: string
      date: number
      amount: number
      currency: string
      item: Recurring
      auto: boolean
    }
  | {
      kind: 'loan'
      id: string
      date: number
      amount: number
      currency: string
      item: Loan
      n: number
    }
  | { kind: 'debt'; id: string; date: number; amount: number; currency: string; item: Debt }

/** Everything due up to `days` ahead (and overdue), soonest first. */
export function upcoming(
  data: { recurring: Recurring[]; loans: Loan[]; debts: Debt[] },
  now = Date.now(),
  days = 7,
): UpcomingItem[] {
  const until = endOfDay(addDays(now, days)).getTime()
  const out: UpcomingItem[] = []
  for (const r of data.recurring) {
    if (r.deletedAt || !r.active) continue
    const next = nextOccurrence(r)
    if (next === null || next > until) continue
    out.push({
      kind: 'recurring',
      id: r.id,
      date: next,
      amount: r.amount,
      currency: r.currency,
      item: r,
      auto: r.auto,
    })
  }
  for (const l of data.loans) {
    if (l.deletedAt || l.closedAt) continue
    const s = loanState(l, now)
    if (!s.next || s.next.date > until) continue
    out.push({
      kind: 'loan',
      id: l.id,
      date: s.next.date,
      amount: s.next.payment,
      currency: l.currency,
      item: l,
      n: s.next.n,
    })
  }
  for (const d of data.debts) {
    if (d.deletedAt || d.closedAt || !d.dueDate) continue
    if (d.dueDate > until) continue
    out.push({
      kind: 'debt',
      id: d.id,
      date: d.dueDate,
      amount: debtLeft(d),
      currency: d.currency,
      item: d,
    })
  }
  return out.sort((a, b) => a.date - b.date)
}
