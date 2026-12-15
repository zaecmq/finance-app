import { describe, expect, it } from 'vitest'
import type { Loan, Recurring } from '../payments/types'
import { buildReminders, DEFAULT_REMINDER_PREFS, dueReminders, type ReminderTexts } from './build'

const d = (y: number, m: number, day: number, h = 12) => new Date(y, m - 1, day, h).getTime()
const NOW = d(2026, 12, 15, 10)
const f = (kind: string) => (a: string, b: string, c: string) => ({
  title: `${kind} ${a}`,
  body: `${b} ${c}`,
})
const texts: ReminderTexts = {
  payment: f('pay'),
  income: f('inc'),
  loan: f('loan'),
  debtOut: f('owe'),
  debtIn: f('owed'),
  payout: f('payout'),
  maturity: f('end'),
  daily: () => ({ title: 'daily', body: '' }),
  today: 'today',
  tomorrow: 'tomorrow',
  inDays: (n) => `in ${n}`,
}
const rec = (over: Partial<Recurring>) =>
  ({
    id: 'r',
    name: 'Netflix',
    type: 'expense',
    amount: 29_900,
    currency: 'UAH',
    accountId: 'a',
    tagIds: [],
    freq: 'month',
    every: 1,
    startDate: d(2026, 12, 17),
    done: 0,
    auto: false,
    active: true,
    icon: 'x',
    color: '#000',
    createdAt: 0,
    updatedAt: 0,
    ...over,
  }) as Recurring
const base = {
  prefs: DEFAULT_REMINDER_PREFS,
  texts,
  lang: 'uk',
  recurring: [],
  loans: [],
  debts: [],
  payouts: [],
  txs: [],
  now: NOW,
}

describe('reminders', () => {
  it('regular payment: a day before at 9:00, stable id, auto ones skipped', () => {
    const q = buildReminders({ ...base, recurring: [rec({}), rec({ id: 'auto', auto: true })] })
    expect(q).toHaveLength(1)
    expect(q[0]).toMatchObject({
      id: 'rec:r:2026-12-17',
      title: 'pay Netflix',
      at: d(2026, 12, 16, 9),
      url: '#/payments',
    })
    expect(q[0]!.body).toContain('in 2')
  })

  it('loans: unpaid rows in the next 2 weeks; debts by due date', () => {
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
      firstPayment: d(2026, 11, 20),
      paid: [{ n: 1, date: 0, amount: 100_000 }],
      note: '',
      icon: 'x',
      color: '#000',
      createdAt: 0,
      updatedAt: 0,
    } as unknown as Loan
    const debt = {
      id: 'x',
      direction: 'owed_to_me',
      person: 'Олег',
      amount: 50_000,
      currency: 'UAH',
      date: 0,
      dueDate: d(2026, 12, 16),
      note: '',
      payments: [],
      createdAt: 0,
      updatedAt: 0,
    }
    const q = buildReminders({ ...base, loans: [loan], debts: [debt as never] })
    expect(q.map((x) => x.id)).toEqual(['debt:x:2026-12-16', 'loan:l:2'])
    expect(q[0]!.title).toBe('owed Олег')
  })

  it('daily "write down": skipped today when something is written, then every evening', () => {
    const prefs = { ...DEFAULT_REMINDER_PREFS, daily: true, recurring: false }
    expect(buildReminders({ ...base, prefs }).filter((x) => x.id.startsWith('daily'))).toHaveLength(
      7,
    )
    const q = buildReminders({ ...base, prefs, txs: [{ date: NOW - 3_600_000 }] })
    expect(q[0]).toMatchObject({ id: 'daily:2026-12-16', at: d(2026, 12, 16, 21) })
  })

  it('due: time has come, not shown, not older than 2 days', () => {
    const q = [
      { id: 'a', at: NOW - 1000, title: '', body: '', url: '' },
      { id: 'b', at: NOW - 1000, title: '', body: '', url: '' },
      { id: 'c', at: NOW + 1000, title: '', body: '', url: '' },
      { id: 'd', at: NOW - 3 * 86_400_000, title: '', body: '', url: '' },
    ]
    expect(dueReminders(q, ['b'], NOW).map((x) => x.id)).toEqual(['a'])
  })
})
