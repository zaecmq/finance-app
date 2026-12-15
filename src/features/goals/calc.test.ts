import { describe, expect, it } from 'vitest'
import type { Transaction } from '../../shared/db/types'
import { avgMonthlySpending, goalProgress } from './calc'

const d = (y: number, m: number, day: number) => new Date(y, m - 1, day, 12).getTime()
const tx = (date: number, amount: number, extra: Partial<Transaction> = {}) =>
  ({
    id: String(Math.random()),
    type: 'expense',
    amount,
    currency: 'UAH',
    date,
    accountId: 'a',
    tagIds: [],
    note: '',
    source: 'manual',
    createdAt: 0,
    updatedAt: 0,
    ...extra,
  }) as Transaction

describe('goals', () => {
  it('average spending over the last 3 full months, only my part, no debts', () => {
    const now = d(2026, 12, 15)
    const txs = [
      tx(d(2026, 9, 5), 3_000_00),
      tx(d(2026, 10, 5), 2_000_00),
      tx(d(2026, 11, 5), 4_000_00, { splitShare: 1_000_00 }), // shared: mine is 3 000
      tx(d(2026, 11, 6), 9_999_00, { debtId: 'x' }), // lent money — not spending
      tx(d(2026, 12, 5), 50_000_00), // this month — not a full month
      tx(d(2026, 8, 5), 100_000_00), // older than 3 months
    ]
    expect(avgMonthlySpending(txs, undefined, now)).toBe(
      Math.round((3_000_00 + 2_000_00 + 3_000_00) / 3),
    )
  })

  it('new user: months before the first operation are not counted', () => {
    const now = d(2026, 12, 15)
    expect(avgMonthlySpending([tx(d(2026, 11, 20), 6_000_00)], undefined, now)).toBe(6_000_00)
    expect(avgMonthlySpending([tx(d(2026, 12, 2), 1_000_00)], undefined, now)).toBe(1_000_00)
  })

  it('progress and how much to put aside per month', () => {
    const p = goalProgress(20_000_00, 50_000_00, d(2027, 6, 1), d(2026, 12, 15))
    expect(p.pct).toBeCloseTo(0.4)
    expect(p.left).toBe(30_000_00)
    expect(p.monthsLeft).toBe(6)
    expect(p.perMonth).toBe(5_000_00)
    expect(goalProgress(60, 50).done).toBe(true)
  })
})
