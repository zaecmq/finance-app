import { describe, expect, it } from 'vitest'
import {
  annuityPayment,
  dueOccurrences,
  liabilities,
  loanSchedule,
  loanState,
  monthlyTotals,
  nextOccurrence,
  occurrence,
  upcoming,
} from './calc'
import type { Debt, Loan, Recurring } from './types'

const d = (y: number, m: number, day: number) => new Date(y, m - 1, day, 10).getTime()
const base = { id: 'x', createdAt: 0, updatedAt: 0, deletedAt: null }

const rec = (over: Partial<Recurring>): Recurring => ({
  ...base,
  name: 'Netflix',
  type: 'expense',
  amount: 29_900,
  currency: 'UAH',
  accountId: 'a',
  tagIds: [],
  freq: 'month',
  every: 1,
  startDate: d(2026, 1, 31),
  done: 0,
  auto: false,
  active: true,
  icon: 'repeat',
  color: '#000',
  ...over,
})

const loan = (over: Partial<Loan>): Loan => ({
  ...base,
  kind: 'credit',
  name: 'Кредит',
  lender: 'monobank',
  principal: 1_200_000,
  currency: 'UAH',
  rate: 0,
  monthlyFeePct: 0,
  oneTimeFee: 0,
  method: 'annuity',
  count: 12,
  startDate: d(2026, 1, 1),
  firstPayment: d(2026, 2, 1),
  paid: [],
  note: '',
  icon: 'landmark',
  color: '#000',
  ...over,
})

describe('regular payments', () => {
  it('monthly on the 31st stays on the last day of short months', () => {
    const r = rec({})
    expect(new Date(occurrence(r, 1)).getDate()).toBe(28) // February
    expect(new Date(occurrence(r, 2)).getDate()).toBe(31) // March — back to 31
  })

  it('due occurrences up to a date, respecting done and the end date', () => {
    const r = rec({ startDate: d(2026, 1, 10), done: 1 })
    expect(dueOccurrences(r, d(2026, 4, 15)).map((x) => new Date(x).getMonth() + 1)).toEqual([
      2, 3, 4,
    ])
    const ended = rec({ startDate: d(2026, 1, 10), endDate: d(2026, 2, 10) })
    expect(dueOccurrences(ended, d(2026, 6, 1))).toHaveLength(2)
    expect(nextOccurrence({ ...ended, done: 2 })).toBeNull()
  })

  it('per month in total: weekly ×52/12, yearly /12', () => {
    const t = monthlyTotals(
      [
        rec({ amount: 12_000 }),
        rec({ freq: 'week', amount: 1_200 }),
        rec({ freq: 'year', amount: 120_000 }),
        rec({ type: 'income', amount: 1_000_000 }),
        rec({ amount: 99_999, active: false }),
      ],
      undefined,
    )
    expect(t.expense).toBe(12_000 + 5_200 + 10_000)
    expect(t.income).toBe(1_000_000)
  })
})

describe('credits & installments', () => {
  it('annuity payment matches the bank formula', () => {
    // 100 000 at 24% for 12 months ≈ 9 456,00
    expect(annuityPayment(10_000_000, 24, 12)).toBe(945_596)
    expect(annuityPayment(1_200_000, 0, 12)).toBe(100_000)
  })

  it('annuity schedule repays the whole body, last row is 0', () => {
    const s = loanSchedule(loan({ principal: 10_000_000, rate: 24 }))
    expect(s).toHaveLength(12)
    expect(s[0]).toMatchObject({ interest: 200_000, payment: 945_596 })
    expect(s.reduce((a, r) => a + r.principal, 0)).toBe(10_000_000)
    expect(s[11]!.left).toBe(0)
  })

  it('installment: equal parts + monthly commission (monobank "Покупка частинами")', () => {
    const l = loan({
      kind: 'installment',
      principal: 3_000_000,
      count: 10,
      monthlyFeePct: 1.9,
      method: 'equal',
    })
    const s = loanSchedule(l)
    expect(s[0]).toMatchObject({ principal: 300_000, fee: 57_000, payment: 357_000 })
    const st = loanState(l, d(2026, 1, 15))
    expect(st.overpay).toBe(570_000)
    expect(st.next?.n).toBe(1)
  })

  it('state after payments: left, next, overdue, done', () => {
    const l = loan({
      paid: [
        { n: 1, date: d(2026, 2, 1), amount: 100_000 },
        { n: 2, date: d(2026, 3, 1), amount: 100_000 },
      ],
    })
    const st = loanState(l, d(2026, 4, 20))
    expect(st.left).toBe(1_000_000)
    expect(st.next?.n).toBe(3)
    expect(st.overdue).toBe(true)
    expect(st.paidTotal).toBe(200_000)
    const all = loanState(
      loan({
        paid: Array.from({ length: 12 }, (_, i) => ({ n: i + 1, date: 0, amount: 100_000 })),
      }),
    )
    expect(all.done).toBe(true)
    expect(all.left).toBe(0)
  })

  it('fixed payment from the bank: interest first, body with the rest', () => {
    const s = loanSchedule(
      loan({ principal: 1_000_000, rate: 12, method: 'fixed', fixedPayment: 300_000, count: 4 }),
    )
    expect(s[0]).toMatchObject({ interest: 10_000, principal: 290_000 })
    expect(s.reduce((a, r) => a + r.principal, 0)).toBe(1_000_000)
  })
})

describe('debts, net worth, upcoming', () => {
  const debt = (over: Partial<Debt>): Debt => ({
    ...base,
    direction: 'i_owe',
    person: 'Олег',
    amount: 500_000,
    currency: 'UAH',
    date: d(2026, 1, 1),
    note: '',
    payments: [{ id: 'p', date: d(2026, 1, 5), amount: 200_000 }],
    ...over,
  })

  it('liabilities: loans + my debts, minus what others owe me', () => {
    const r = liabilities(
      [loan({})],
      [
        debt({}),
        debt({ direction: 'owed_to_me', amount: 100_000, payments: [] }),
        debt({ closedAt: 1 }),
      ],
      { USD: 42 },
    )
    expect(r).toEqual({ owe: 1_200_000 + 300_000, owed: 100_000 })
  })

  it('upcoming merges everything due within a week, soonest first', () => {
    const now = d(2026, 2, 27)
    const list = upcoming(
      {
        recurring: [rec({ startDate: d(2026, 3, 2) })],
        loans: [loan({ firstPayment: d(2026, 3, 1) })],
        debts: [debt({ dueDate: d(2026, 2, 25) }), debt({ dueDate: d(2026, 5, 1) })],
      },
      now,
    )
    expect(list.map((x) => x.kind)).toEqual(['debt', 'loan', 'recurring'])
    expect(list[0]!.amount).toBe(300_000)
  })
})
