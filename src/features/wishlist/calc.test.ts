import { describe, expect, it } from 'vitest'
import type { Transaction } from '../../shared/db/types'
import { avgMonthly, coolingFor, COOLING_MS, isCooling, wishCost } from './calc'

const d = (y: number, m: number, day: number) => new Date(y, m - 1, day, 12).getTime()
const tx = (date: number, amount: number, type: 'income' | 'expense' = 'income') =>
  ({
    id: String(date + amount),
    type,
    amount,
    currency: 'UAH',
    date,
    accountId: 'a',
    tagIds: [],
    note: '',
    source: 'manual',
    createdAt: 0,
    updatedAt: 0,
  }) as Transaction

describe('wishlist', () => {
  it('24-hour rule only from the threshold', () => {
    expect(coolingFor(99_900, 100_000, 0)).toBeNull()
    expect(coolingFor(100_000, 100_000, 0)).toBe(COOLING_MS)
    expect(coolingFor(5_000_000, 0, 0)).toBeNull()
    expect(isCooling({ status: 'wish', coolingUntil: 10 }, 5)).toBe(true)
    expect(isCooling({ status: 'wish', coolingUntil: 10 }, 11)).toBe(false)
  })
  it('average income per month, hours of work and share of fun budget', () => {
    const now = d(2026, 12, 15)
    const avg = avgMonthly(
      [
        tx(d(2026, 9, 5), 3_000_000),
        tx(d(2026, 10, 5), 3_000_000),
        tx(d(2026, 11, 5), 3_000_000),
        tx(d(2026, 12, 1), 9_000_000),
      ],
      undefined,
      (t) => t.type === 'income',
      now,
    )
    expect(avg).toBe(3_000_000)
    expect(wishCost(600_000, 20_000, 300_000)).toEqual({ hours: 30, funShare: 2 })
    expect(wishCost(600_000, 0, 0)).toEqual({ hours: null, funShare: null })
  })
})
