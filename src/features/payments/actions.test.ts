import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import { FinanceDB } from '../../shared/db/db'
import type { Account } from '../../shared/db/types'
import { countsInStats, statAmount } from '../../shared/lib/tx'
import {
  addDebtPayment,
  addTheyPaid,
  settleUp,
  syncSplitDebt,
  whoOwesWhom,
  confirmRecurring,
  payLoan,
  runAutoRecurring,
  saveDebt,
  skipRecurring,
  unpayLoan,
} from './actions'
import type { Debt, Loan, Recurring } from './types'

const d = (y: number, m: number, day: number) => new Date(y, m - 1, day, 10).getTime()
let db: FinanceDB

beforeEach(async () => {
  db = new FinanceDB(`t-${Math.random()}`)
  await db.accounts.add({
    id: 'a',
    name: 'Mono',
    type: 'bank_card',
    currency: 'UAH',
    icon: 'x',
    color: '#000',
    initialBalance: 0,
    includeInTotal: true,
    archived: false,
    order: 0,
  } as Account)
})

const rec = (over: Partial<Recurring>) =>
  ({
    name: 'Spotify',
    type: 'expense',
    amount: 15_000,
    currency: 'UAH',
    accountId: 'a',
    tagIds: [],
    freq: 'month',
    every: 1,
    startDate: d(2026, 10, 5),
    done: 0,
    auto: true,
    active: true,
    icon: 'repeat',
    color: '#000',
    ...over,
  }) as Recurring

describe('payments actions', () => {
  it('auto regular payments create each missed month once', async () => {
    await db.recurring.add(rec({ id: 'r' }))
    expect(await runAutoRecurring(db, d(2026, 12, 15))).toBe(3)
    expect(await runAutoRecurring(db, d(2026, 12, 15))).toBe(0)
    const txs = await db.transactions.toArray()
    expect(txs).toHaveLength(3)
    expect(txs[0]).toMatchObject({
      recurringId: 'r',
      note: 'Spotify',
      amount: 15_000,
      type: 'expense',
    })
    expect((await db.recurring.get('r'))!.done).toBe(3)
  })

  it('manual: confirm creates one operation, skip just moves on', async () => {
    await db.recurring.add(rec({ id: 'r', auto: false }))
    expect(await runAutoRecurring(db, d(2026, 12, 15))).toBe(0)
    await confirmRecurring(db, (await db.recurring.get('r'))!, undefined, d(2026, 12, 15))
    await skipRecurring(db, (await db.recurring.get('r'))!)
    expect(await db.transactions.count()).toBe(1)
    expect((await db.transactions.toArray())[0]!.date).toBe(d(2026, 10, 5))
    expect((await db.recurring.get('r'))!.done).toBe(2)
  })

  it('debt through an account + returns close it', async () => {
    const debt = {
      id: 'dbt',
      direction: 'owed_to_me',
      person: 'Олег',
      amount: 100_000,
      currency: 'UAH',
      date: d(2026, 12, 1),
      note: '',
      payments: [],
    } as unknown as Debt
    await saveDebt(db, debt, { withAccount: 'a', note: 'Олег' })
    const lent = await db.transactions.toArray()
    expect(lent[0]).toMatchObject({ type: 'expense', debtId: 'dbt', amount: 100_000 })
    await addDebtPayment(db, (await db.debts.get('dbt'))!, {
      amount: 40_000,
      date: d(2026, 12, 5),
      accountId: 'a',
      note: '',
    })
    await addDebtPayment(db, (await db.debts.get('dbt'))!, {
      amount: 60_000,
      date: d(2026, 12, 9),
      accountId: null,
      note: '',
    })
    const after = (await db.debts.get('dbt'))!
    expect(after.closedAt).toBe(d(2026, 12, 9))
    expect(await db.transactions.count()).toBe(2)
  })

  it('loan payment creates an expense and can be undone', async () => {
    await db.loans.add({
      id: 'l',
      kind: 'installment',
      name: 'iPhone',
      lender: 'monobank',
      principal: 300_000,
      currency: 'UAH',
      rate: 0,
      monthlyFeePct: 0,
      oneTimeFee: 0,
      method: 'equal',
      count: 3,
      startDate: d(2026, 12, 1),
      firstPayment: d(2026, 12, 1),
      paid: [],
      note: '',
      icon: 'x',
      color: '#000',
    } as unknown as Loan)
    await payLoan(db, (await db.loans.get('l'))!, 1, { accountId: 'a', note: 'iPhone 1/3' })
    let l = (await db.loans.get('l'))!
    expect(l.paid).toHaveLength(1)
    const t = (await db.transactions.toArray())[0]!
    expect(t).toMatchObject({ amount: 100_000, loanId: 'l', type: 'expense' })
    await unpayLoan(db, l, 1)
    l = (await db.loans.get('l'))!
    expect(l.paid).toHaveLength(0)
    expect((await db.transactions.get(t.id))!.deletedAt).toBeTruthy()
  })

  it('shared expense: I paid → they owe their part, only mine counts; they paid → my part is spending when I pay back', async () => {
    // I paid 1000, 50/50 with Олена
    const txId = await db.transactions.add({
      type: 'expense',
      accountId: 'a',
      amount: 100_000,
      currency: 'UAH',
      date: d(2026, 12, 1),
      tagIds: [],
      note: '',
      source: 'manual',
      splitShare: 50_000,
    } as never)
    const splitId = await syncSplitDebt(
      db,
      { currency: 'UAH', date: d(2026, 12, 1), note: 'Кафе' },
      { person: 'Олена', share: 50_000 },
    )
    await db.transactions.update(txId, { splitId })
    const t = (await db.transactions.get(txId))!
    expect(statAmount(t)).toBe(50_000)
    // they paid 600 for both, my part 300
    await addTheyPaid(db, {
      person: 'олена ',
      myShare: 30_000,
      currency: 'UAH',
      date: d(2026, 12, 2),
      note: 'Таксі',
      categoryId: 'transport',
    })
    const rows = whoOwesWhom(await db.debts.toArray())
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({ person: 'Олена', net: 20_000 })
    // settle through the account: +500 return (not income), −300 my real spending
    await settleUp(db, rows[0]!, 'a')
    const all = await db.transactions.toArray()
    const back = all.find((x) => x.type === 'income')!
    const mine = all.find((x) => x.type === 'expense' && x.categoryId === 'transport')!
    expect(countsInStats(back)).toBe(false)
    expect(countsInStats(mine)).toBe(true)
    expect(mine.amount).toBe(30_000)
    expect(whoOwesWhom(await db.debts.toArray())).toHaveLength(0)
    // no longer shared → the debt goes away (if nothing was returned)
    const s2 = await syncSplitDebt(
      db,
      { currency: 'UAH', date: 0, note: '' },
      { person: 'Ігор', share: 10_000 },
    )
    await syncSplitDebt(db, { splitId: s2, currency: 'UAH', date: 0, note: '' }, null)
    expect((await db.debts.get(s2!))!.deletedAt).toBeTruthy()
  })
})
