import { describe, expect, it } from 'vitest'
import type { Transaction } from '../../shared/db/types'
import type { Loan, Recurring } from '../payments/types'
import {
  balanceHistory,
  byCategory,
  calendarMonth,
  foldSlices,
  forecastMonthEnd,
  monthly,
} from './calc'

const d = (y: number, m: number, day: number, h = 12) => new Date(y, m - 1, day, h).getTime()
let seq = 0
const tx = (over: Partial<Transaction>) =>
  ({
    id: `t${seq++}`,
    type: 'expense',
    amount: 10_000,
    currency: 'UAH',
    accountId: 'a',
    tagIds: [],
    note: '',
    source: 'manual',
    date: d(2026, 12, 10),
    createdAt: 0,
    updatedAt: 0,
    ...over,
  }) as Transaction
const cats = [{ id: 'food' }, { id: 'cafe', parentId: 'food' }, { id: 'taxi' }]
const NOW = d(2026, 12, 15)

describe('analytics', () => {
  it('by category: subs roll up, my share only, no debts, sorted', () => {
    const r = byCategory(
      [
        tx({ categoryId: 'food', amount: 30_000 }),
        tx({ categoryId: 'cafe', amount: 40_000, splitShare: 20_000 }),
        tx({ categoryId: 'taxi', amount: 10_000 }),
        tx({ amount: 5_000 }),
        tx({ categoryId: 'taxi', amount: 99_000, debtId: 'x' }),
        tx({ type: 'income', amount: 1_000_000 }),
        tx({ categoryId: 'taxi', amount: 7_000, date: d(2026, 11, 30) }),
      ],
      cats,
      undefined,
      d(2026, 12, 1, 0),
      d(2027, 1, 1, 0),
    )
    expect(r.total).toBe(65_000)
    expect(r.slices.map((s) => [s.id, s.value])).toEqual([
      ['food', 50_000],
      ['taxi', 10_000],
      [null, 5_000],
    ])
    expect(r.slices[0]!.subs).toEqual([{ id: 'cafe', value: 20_000 }])
    expect(r.slices[0]!.share).toBeCloseTo(50 / 65)
  })

  it('fold to 6 slices: the tail becomes "other"', () => {
    const slices = Array.from({ length: 9 }, (_, i) => ({
      id: `c${i}`,
      value: 10 - i,
      share: (10 - i) / 54,
      subs: [],
    }))
    const f = foldSlices(slices)
    expect(f).toHaveLength(6)
    expect(f[5]).toMatchObject({ id: '__rest', value: 5 + 4 + 3 + 2 })
  })

  it('monthly income / expense for the last months', () => {
    const m = monthly(
      [
        tx({ amount: 10_000, date: d(2026, 10, 3) }),
        tx({ type: 'income', amount: 50_000, date: d(2026, 12, 1) }),
        tx({ amount: 5_000, date: d(2026, 12, 2) }),
        tx({ amount: 1, date: d(2026, 9, 1) }),
      ],
      undefined,
      3,
      NOW,
    )
    expect(m.map((p) => [new Date(p.month).getMonth() + 1, p.income, p.expense, p.net])).toEqual([
      [10, 0, 10_000, -10_000],
      [11, 0, 0, 0],
      [12, 50_000, 5_000, 45_000],
    ])
  })

  it("balance history ends at today's total and steps back through operations", () => {
    const accounts = [
      { id: 'a', currency: 'UAH', includeInTotal: true, archived: false },
      { id: 'b', currency: 'UAH', includeInTotal: false, archived: false },
    ]
    const h = balanceHistory(
      accounts,
      100_000,
      [
        tx({ amount: 20_000, date: d(2026, 12, 14) }),
        tx({ type: 'income', amount: 50_000, date: d(2026, 12, 13) }),
        tx({
          type: 'transfer',
          accountId: 'a',
          toAccountId: 'b',
          amount: 10_000,
          date: d(2026, 12, 15, 9),
        }),
      ],
      undefined,
      d(2026, 12, 12),
      NOW,
    )
    expect(h.map((p) => p.value)).toEqual([80_000, 130_000, 110_000, 100_000])
  })

  it('forecast: now − regular − loans − everyday × days + income', () => {
    const rec = (over: Partial<Recurring>) =>
      ({
        id: 'r',
        name: 'x',
        type: 'expense',
        amount: 30_000,
        currency: 'UAH',
        accountId: 'a',
        tagIds: [],
        freq: 'month',
        every: 1,
        startDate: d(2026, 12, 20),
        done: 0,
        auto: false,
        active: true,
        icon: 'x',
        color: '#000',
        createdAt: 0,
        updatedAt: 0,
        ...over,
      }) as Recurring
    const loan = {
      id: 'l',
      kind: 'installment',
      name: 'iPhone',
      lender: '',
      principal: 300_000,
      currency: 'UAH',
      rate: 0,
      monthlyFeePct: 0,
      oneTimeFee: 0,
      method: 'equal',
      count: 3,
      startDate: d(2026, 11, 1),
      firstPayment: d(2026, 11, 25),
      paid: [{ n: 1, date: 0, amount: 100_000 }],
      note: '',
      icon: 'x',
      color: '#000',
      createdAt: 0,
      updatedAt: 0,
    } as unknown as Loan
    const txs = [
      tx({ amount: 30_000, date: d(2026, 12, 1) }),
      tx({ amount: 30_000, date: d(2026, 11, 20) }),
      tx({ amount: 999_999, date: d(2026, 12, 2), recurringId: 'r' }), // already planned
      tx({ amount: 1, date: d(2026, 10, 1) }), // old: makes the span a full 30 days
    ]
    const f = forecastMonthEnd({
      balance: 1_000_000,
      txs,
      recurring: [rec({}), rec({ type: 'income', amount: 200_000, startDate: d(2026, 12, 25) })],
      loans: [loan],
      rates: undefined,
      now: NOW,
    })
    expect(f.regular).toBe(30_000)
    expect(f.income).toBe(200_000)
    expect(f.loans).toBe(100_000) // payment 2 (25 Dec); payment 3 is in January
    expect(f.perDay).toBe(2_000)
    expect(f.daysLeft).toBe(16)
    expect(f.result).toBe(1_000_000 - 30_000 - 100_000 - 32_000 + 200_000)
  })

  it('calendar month: spent per day + planned payments', () => {
    const rec = {
      id: 'r',
      name: 'Netflix',
      type: 'expense',
      amount: 29_900,
      currency: 'UAH',
      accountId: 'a',
      tagIds: [],
      freq: 'week',
      every: 1,
      startDate: d(2026, 12, 3),
      done: 2,
      auto: false,
      active: true,
      icon: 'x',
      color: '#000',
      createdAt: 0,
      updatedAt: 0,
    } as Recurring
    const days = calendarMonth({
      month: NOW,
      txs: [tx({ amount: 5_000, date: d(2026, 12, 15) })],
      rates: undefined,
      recurring: [rec],
      loans: [],
      debts: [],
      payouts: [
        {
          holdingId: 'h',
          date: d(2026, 12, 20),
          amount: 41_200,
          currency: 'UAH',
          title: 'Депозит',
        },
      ],
      now: NOW,
    })
    expect(days).toHaveLength(31)
    expect(days[14]!.expense).toBe(5_000)
    expect(
      days
        .filter((x) => x.plans.some((p) => p.kind === 'recurring'))
        .map((x) => new Date(x.date).getDate()),
    ).toEqual([17, 24, 31])
    expect(days[19]!.plans[0]).toMatchObject({ kind: 'savings', amount: 41_200 })
  })

  it('months follow the financial month start day', () => {
    // month starts on the 10th: 9 Dec belongs to Nov 10 – Dec 9, 10 Dec to Dec 10 – Jan 9
    const m = monthly(
      [tx({ date: d(2026, 12, 9), amount: 1_000 }), tx({ date: d(2026, 12, 10), amount: 2_000 })],
      undefined,
      2,
      NOW,
      10,
    )
    expect(m.map((p) => new Date(p.month).getDate())).toEqual([10, 10])
    expect(m.map((p) => p.expense)).toEqual([1_000, 2_000])
  })

  it('forecast runs to the end of the financial month', () => {
    // 15 Dec, month starts on the 20th → ends 19 Dec: 4 days left
    const f = forecastMonthEnd({
      balance: 0,
      txs: [],
      recurring: [],
      loans: [],
      rates: undefined,
      now: NOW,
      startDay: 20,
    })
    expect(f.daysLeft).toBe(4)
  })
})
