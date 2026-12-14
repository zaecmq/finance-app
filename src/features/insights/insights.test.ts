import { describe, expect, it } from 'vitest'
import type { Category, Transaction } from '../../shared/db/types'
import { daysElapsed, periodContaining } from '../../shared/lib/period'
import { computeInsights, toUAH } from './insights'

let n = 0
const tx = (p: Partial<Transaction>) =>
  ({
    id: `t${n++}`,
    type: 'expense',
    accountId: 'a',
    currency: 'UAH',
    tagIds: [],
    note: '',
    source: 'manual',
    deletedAt: null,
    ...p,
  }) as Transaction
const cat = (id: string, parentId?: string) => ({ id, parentId, kind: 'expense' }) as Category
const d = (y: number, m: number, day: number, h = 12) => new Date(y, m - 1, day, h).getTime()

describe('periodContaining', () => {
  it('calendar month by default', () => {
    const p = periodContaining(new Date(2026, 11, 14))
    expect(p.start).toEqual(new Date(2026, 11, 1))
    expect(p.end).toEqual(new Date(2027, 0, 1))
  })
  it('custom start day (salary on the 10th)', () => {
    const p = periodContaining(new Date(2026, 11, 5), 10)
    expect(p.start).toEqual(new Date(2026, 10, 10))
    expect(p.end).toEqual(new Date(2026, 11, 10))
  })
  it('counts elapsed days', () => {
    const p = periodContaining(new Date(2026, 11, 14))
    expect(daysElapsed(p, new Date(2026, 11, 14, 22))).toBe(14)
  })
})

describe('toUAH', () => {
  it('prefers the stored rate snapshot', () => {
    expect(toUAH(tx({ amount: 1000, currency: 'USD', fxRate: 40 }), { USD: 50 })).toBe(40000)
    expect(toUAH(tx({ amount: 1000, currency: 'USD' }), { USD: 50 })).toBe(50000)
    expect(toUAH(tx({ amount: 1000, currency: 'PLN' }), {})).toBeNull()
  })
})

describe('computeInsights', () => {
  // December 2026: 1st is Tuesday; 5–6 and 12–13 are weekends
  const now = new Date(2026, 11, 14, 20)
  const period = periodContaining(now)
  const cats = [cat('food'), cat('cafe'), cat('coffee', 'cafe'), cat('taxi')]
  const txs = [
    tx({ amount: 100000, categoryId: 'food', date: d(2026, 12, 2) }), // Wed
    tx({ amount: 30000, categoryId: 'coffee', date: d(2026, 12, 5) }), // Sat
    tx({ amount: 40000, categoryId: 'cafe', date: d(2026, 12, 6) }), // Sun
    tx({ amount: 20000, categoryId: 'taxi', date: d(2026, 12, 10) }),
    tx({ type: 'income', amount: 2500000, date: d(2026, 12, 1) }),
    tx({ type: 'transfer', amount: 999999, date: d(2026, 12, 3) }),
    tx({ amount: 30000, categoryId: 'cafe', date: d(2026, 11, 20) }), // previous month
    tx({ amount: 150000, categoryId: 'food', date: d(2026, 11, 21) }),
    tx({ amount: 5000000, categoryId: 'food', date: d(2026, 12, 3), deletedAt: 1 }),
  ]
  const r = computeInsights(txs, cats, { UAH: 1 }, period, now)

  it('totals and averages', () => {
    expect(r.spent).toBe(190000)
    expect(r.spentPrev).toBe(180000)
    expect(r.income).toBe(2500000)
    expect(r.count).toBe(4)
    expect(r.avgPerDay).toBe(Math.round(190000 / 14))
    expect(r.projected).toBe(Math.round((190000 / 14) * 31))
  })

  it('biggest expense and top categories (subcategories roll up)', () => {
    expect(r.biggest?.amount).toBe(100000)
    expect(r.top.map((t) => [t.categoryId, t.sum])).toEqual([
      ['food', 100000],
      ['cafe', 70000],
      ['taxi', 20000],
    ])
  })

  it('weekend vs weekday averages', () => {
    // 4 weekend days (5,6,12,13), 10 weekdays
    expect(r.weekendAvg).toBe(Math.round(70000 / 4))
    expect(r.weekdayAvg).toBe(Math.round(120000 / 10))
  })

  it('finds the category that grew the most', () => {
    expect(r.growth?.categoryId).toBe('cafe')
    expect(r.growth?.pct).toBeCloseTo((70000 - 30000) / 30000)
  })
})
