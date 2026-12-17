import { addDays, endOfDay, endOfQuarter, format, startOfDay, startOfQuarter } from 'date-fns'
import type { FopSettings } from '../../shared/db/settings'
import type { Account, Transaction } from '../../shared/db/types'
import { toMajor } from '../../shared/lib/money'
import type { RatesToUAH } from '../../shared/lib/rates'
import { toUAH } from '../insights/insights'

/**
 * ФОП on the single tax (groups 1–3): business income, the year's limit, the taxes for each
 * period (ЄП — single tax, ВЗ — military levy, ЄСВ — social contribution for oneself), their
 * deadlines and what is already paid. All money in UAH kopiyky.
 *
 * Rules (checked 17.12.2026):
 * - ЄСВ for oneself: 22 % of the minimum wage a month, paid each quarter by the 20th of the
 *   month after it.
 * - Groups 1–2: ЄП a fixed sum set by the local council, at most 10 % of the subsistence
 *   minimum (group 1) / 20 % of the minimum wage (group 2); ВЗ 10 % of the minimum wage;
 *   both paid in advance by the 20th of each month. Yearly declaration: 60 days after the year.
 * - Group 3: ЄП 5 % of income (3 % for VAT payers) + ВЗ 1 % of income, each quarter;
 *   declaration 40 days after the quarter, payment 10 days after that (50 days).
 * - Income limits: 167 / 834 / 1167 minimum wages; income over the limit is taxed at 15 %.
 */

export type TaxKind = 'ep' | 'vz' | 'esv'

/** minimum wage and subsistence minimum (for working-age people) on 1 January, kopiyky */
export interface YearParams {
  mzp: number
  pm: number
  /** false: no figures for this year yet — the nearest known year's are used */
  known: boolean
}

export const KNOWN_YEARS: Record<number, { mzp: number; pm: number }> = {
  2026: { mzp: 8647_00, pm: 3328_00 },
  2027: { mzp: 9546_00, pm: 3691_00 },
}

export function yearParams(year: number, s: Pick<FopSettings, 'overrides'>): YearParams {
  const years = Object.keys(KNOWN_YEARS).map(Number)
  const nearest = years.reduce((a, b) => (Math.abs(b - year) < Math.abs(a - year) ? b : a))
  const base = KNOWN_YEARS[year] ?? KNOWN_YEARS[nearest]!
  const o = s.overrides[String(year)] ?? {}
  return {
    mzp: o.mzp ?? base.mzp,
    pm: o.pm ?? base.pm,
    known: year in KNOWN_YEARS || !!(o.mzp && o.pm),
  }
}

const LIMIT_MULT = { 1: 167, 2: 834, 3: 1167 } as const
export const EXCESS_RATE = 15

export const limitOf = (group: 1 | 2 | 3, p: YearParams) => LIMIT_MULT[group] * p.mzp
export const esvMonth = (p: YearParams) => Math.round(p.mzp * 0.22)
export const vzMonth = (p: YearParams) => Math.round(p.mzp * 0.1)
/** the highest monthly ЄП for groups 1–2 */
export const epMax = (group: 1 | 2, p: YearParams) =>
  group === 1 ? Math.round(p.pm * 0.1) : Math.round(p.mzp * 0.2)
export const epMonth = (s: FopSettings, p: YearParams) =>
  s.group === 3 ? 0 : (s.monthlyTax ?? epMax(s.group, p))
/** group 3: % of income */
export const epRate = (s: Pick<FopSettings, 'vat'>) => (s.vat ? 3 : 5)

/** is this an income of the business (on a ФОП account, not a refund / loan / own money)? */
export function isFopIncome(tx: Transaction, fopAccounts: Set<string>): boolean {
  return (
    !tx.deletedAt &&
    tx.type === 'income' &&
    fopAccounts.has(tx.accountId) &&
    !tx.fopExclude &&
    !tx.debtId &&
    !tx.loanId &&
    !tx.cashbackFrom
  )
}

export const fopAccountIds = (accounts: Account[]) =>
  new Set(accounts.filter((a) => a.isFop && !a.deletedAt).map((a) => a.id))

/** business income between two moments, UAH (foreign money at the rate of the day it came) */
export function fopIncome(
  txs: Transaction[],
  fopAccounts: Set<string>,
  from: number,
  to: number,
  rates: RatesToUAH | undefined,
): number {
  let sum = 0
  for (const tx of txs)
    if (tx.date >= from && tx.date <= to && isFopIncome(tx, fopAccounts))
      sum += toUAH(tx, rates) ?? 0
  return sum
}

export interface Obligation {
  /** `${kind}:${period}` */
  id: string
  kind: TaxKind
  /** '2026-12' (a month) or '2026-Q4' (a quarter) */
  period: string
  year: number
  /** 0–11 for a monthly payment */
  month?: number
  /** 1–4 for a quarterly payment */
  quarter?: number
  from: number
  to: number
  due: number
  amount: number
  paid: number
  status: 'paid' | 'overdue' | 'due' | 'upcoming'
}

export interface Declaration {
  id: string
  year: number
  /** group 3: the quarter; groups 1–2: the whole year */
  quarter?: number
  due: number
}

export interface FopPlan {
  obligations: Obligation[]
  declarations: Declaration[]
}

const quarterRange = (year: number, q: number) => {
  const from = startOfQuarter(new Date(year, (q - 1) * 3, 1)).getTime()
  return { from, to: endOfQuarter(from).getTime() }
}
export const quarterOf = (ms: number) => {
  const d = new Date(ms)
  return { year: d.getFullYear(), quarter: Math.floor(d.getMonth() / 3) + 1 }
}
const day = (y: number, m: number, d: number) => new Date(y, m, d).getTime()

/** how much was paid for a tax and period (expenses marked with fopTax / fopPeriod) */
export function paidFor(
  txs: Transaction[],
  kind: TaxKind,
  period: string,
  rates: RatesToUAH | undefined,
): number {
  let sum = 0
  for (const tx of txs)
    if (!tx.deletedAt && tx.type === 'expense' && tx.fopTax === kind && tx.fopPeriod === period)
      sum += toUAH(tx, rates) ?? 0
  return sum
}

/**
 * Every tax payment and declaration of the given years, from the moment tracking started
 * (`since`) up to two months ahead.
 */
export function fopPlan(p: {
  s: FopSettings
  txs: Transaction[]
  fopAccounts: Set<string>
  rates: RatesToUAH | undefined
  years: number[]
  now?: number
}): FopPlan {
  const now = p.now ?? Date.now()
  const horizon = addDays(now, 62).getTime()
  const { s } = p
  const obligations: Obligation[] = []
  const declarations: Declaration[] = []

  const add = (o: Omit<Obligation, 'id' | 'paid' | 'status'>) => {
    if (o.to < s.since || o.from > horizon || o.amount <= 0) return
    const paid = paidFor(p.txs, o.kind, o.period, p.rates)
    const status: Obligation['status'] =
      paid >= o.amount
        ? 'paid'
        : now > endOfDay(o.due).getTime()
          ? 'overdue'
          : now >= o.from || o.due - now < 30 * 86_400_000
            ? 'due'
            : 'upcoming'
    obligations.push({ ...o, id: `${o.kind}:${o.period}`, paid, status })
  }

  for (const year of p.years) {
    const yp = yearParams(year, s)
    for (let q = 1; q <= 4; q++) {
      const { from, to } = quarterRange(year, q)
      const period = `${year}-Q${q}`
      if (!s.esvExempt)
        add({
          kind: 'esv',
          period,
          year,
          quarter: q,
          from,
          to,
          due: day(year, q * 3, 20),
          amount: esvMonth(yp) * 3,
        })
      if (s.group === 3) {
        // income so far in the quarter (the current one keeps growing)
        const income = fopIncome(p.txs, p.fopAccounts, from, to, p.rates)
        const due = startOfDay(addDays(to, 50)).getTime()
        add({
          kind: 'ep',
          period,
          year,
          quarter: q,
          from,
          to,
          due,
          amount: Math.round((income * epRate(s)) / 100),
        })
        add({
          kind: 'vz',
          period,
          year,
          quarter: q,
          from,
          to,
          due,
          amount: Math.round(income / 100),
        })
        if (to >= s.since && from <= horizon)
          declarations.push({
            id: `decl:${period}`,
            year,
            quarter: q,
            due: startOfDay(addDays(to, 40)).getTime(),
          })
      }
    }
    if (s.group !== 3) {
      for (let m = 0; m < 12; m++) {
        const from = day(year, m, 1)
        const to = day(year, m + 1, 1) - 1
        const period = format(from, 'yyyy-MM')
        const due = day(year, m, 20)
        add({ kind: 'ep', period, year, month: m, from, to, due, amount: epMonth(s, yp) })
        add({ kind: 'vz', period, year, month: m, from, to, due, amount: vzMonth(yp) })
      }
      const end = day(year, 11, 31)
      if (end >= s.since)
        declarations.push({ id: `decl:${year}`, year, due: addDays(end, 60).getTime() })
    }
  }
  obligations.sort((a, b) => a.due - b.due || a.kind.localeCompare(b.kind))
  declarations.sort((a, b) => a.due - b.due)
  return { obligations, declarations }
}

export interface FopYear {
  year: number
  params: YearParams
  income: number
  limit: number
  /** 0…1+ */
  used: number
  excess: number
  /** 15 % of the income over the limit */
  excessTax: number
}

export function fopYear(p: {
  s: FopSettings
  txs: Transaction[]
  fopAccounts: Set<string>
  rates: RatesToUAH | undefined
  year: number
}): FopYear {
  const params = yearParams(p.year, p.s)
  const income = fopIncome(
    p.txs,
    p.fopAccounts,
    day(p.year, 0, 1),
    day(p.year + 1, 0, 1) - 1,
    p.rates,
  )
  const limit = limitOf(p.s.group, params)
  const excess = Math.max(0, income - limit)
  return {
    year: p.year,
    params,
    income,
    limit,
    used: limit ? income / limit : 0,
    excess,
    excessTax: Math.round((excess * EXCESS_RATE) / 100),
  }
}

/** unpaid sums of the listed payments: what to keep aside for taxes */
export const toSetAside = (obligations: Obligation[]) =>
  obligations.reduce((s, o) => s + (o.status === 'paid' ? 0 : Math.max(0, o.amount - o.paid)), 0)

/** the income book for a year: one CSV line per business income (semicolons, Excel-friendly) */
export function incomeBookCsv(p: {
  txs: Transaction[]
  accounts: Account[]
  fopAccounts: Set<string>
  rates: RatesToUAH | undefined
  year: number
  headers: string[]
}): string {
  const from = day(p.year, 0, 1)
  const to = day(p.year + 1, 0, 1) - 1
  const num = (minor: number) => (minor / 100).toFixed(2).replace('.', ',')
  const esc = (v: string) => (/[;"\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v)
  const name = (id: string) => p.accounts.find((a) => a.id === id)?.name ?? ''
  const rows = p.txs
    .filter((t) => t.date >= from && t.date <= to && isFopIncome(t, p.fopAccounts))
    .sort((a, b) => a.date - b.date)
  let total = 0
  const lines = rows.map((t) => {
    const uah = toUAH(t, p.rates) ?? 0
    total += uah
    const foreign = t.currency !== 'UAH'
    return [
      format(t.date, 'dd.MM.yyyy'),
      num(uah),
      t.currency,
      foreign ? String(toMajor(t.amount, t.currency)).replace('.', ',') : '',
      foreign && t.fxRate ? String(t.fxRate).replace('.', ',') : '',
      esc(name(t.accountId)),
      esc(t.note ?? ''),
    ].join(';')
  })
  return '\uFEFF' + [p.headers.join(';'), ...lines, `;${num(total)}`].join('\r\n')
}
