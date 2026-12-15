import { describe, expect, it } from 'vitest'
import type { Account, Category, Transaction } from '../../shared/db/types'
import type { MonoStatementItem } from './api'
import { ruleKey } from './mcc'
import { alignedInitial, planImport, type PlanContext } from './plan'

const base = { createdAt: 0, updatedAt: 0 }
const acc = (id: string, type: Account['type'], currency = 'UAH'): Account => ({
  ...base,
  id,
  name: id,
  type,
  currency,
  icon: 'x',
  color: '#000',
  initialBalance: 0,
  includeInTotal: true,
  archived: false,
  order: 0,
})
const cat = (key: string, kind: Category['kind']): Category => ({
  ...base,
  id: `c-${key}`,
  name: key,
  builtinKey: key,
  kind,
  icon: 'x',
  color: '#000',
  order: 0,
})
const T = 1_765_000_000 // seconds, some day in Dec 2025
const item = (p: Partial<MonoStatementItem>): MonoStatementItem => ({
  id: 'i1',
  time: T,
  description: 'АТБ',
  mcc: 5411,
  amount: -15000,
  operationAmount: -15000,
  currencyCode: 980,
  balance: 100000,
  ...p,
})
const ctx = (over: Partial<PlanContext> = {}): PlanContext => ({
  accountFor: { white: 'card', jar: 'jar' },
  accounts: [acc('card', 'bank_card'), acc('jar', 'bank_jar'), acc('cash', 'cash')],
  categories: [
    cat('groceries', 'expense'),
    cat('cafe', 'expense'),
    cat('other', 'expense'),
    cat('cashback', 'income'),
    cat('other_income', 'income'),
  ],
  rules: {},
  existing: [],
  ...over,
})
const tx = (p: Partial<Transaction>): Transaction =>
  ({
    ...base,
    id: 't1',
    type: 'expense',
    accountId: 'card',
    amount: 15000,
    currency: 'UAH',
    tagIds: [],
    note: '',
    date: T * 1000,
    source: 'manual',
    ...p,
  }) as Transaction

describe('planImport', () => {
  it('turns a card payment into an expense with category by MCC and cashback', () => {
    const r = planImport([{ monoId: 'white', items: [item({ cashbackAmount: 150 })] }], ctx())
    expect(r.add).toHaveLength(1)
    expect(r.add[0]).toMatchObject({
      type: 'expense',
      accountId: 'card',
      amount: 15000,
      categoryId: 'c-groceries',
      cashback: 150,
      source: 'monobank',
      externalId: 'mono:i1',
      date: T * 1000,
    })
  })

  it('income gets a category from its description', () => {
    const r = planImport(
      [
        {
          monoId: 'white',
          items: [item({ amount: 2500, description: 'Виведення кешбеку', mcc: 0 })],
        },
      ],
      ctx(),
    )
    expect(r.add[0]).toMatchObject({ type: 'income', categoryId: 'c-cashback' })
  })

  it('does not import the same operation twice', () => {
    const r = planImport(
      [{ monoId: 'white', items: [item({})] }],
      ctx({ existing: [tx({ source: 'monobank', externalId: 'mono:i1' })] }),
    )
    expect(r.add).toHaveLength(0)
    expect(r.update).toHaveLength(0)
  })

  it('joins card → jar halves into one transfer', () => {
    const r = planImport(
      [
        {
          monoId: 'white',
          items: [item({ id: 'o', amount: -50000, mcc: 4829, description: 'На банку' })],
        },
        {
          monoId: 'jar',
          items: [
            item({
              id: 'in',
              amount: 50000,
              time: T + 5,
              mcc: 4829,
              description: 'З білої картки',
            }),
          ],
        },
      ],
      ctx(),
    )
    expect(r.add).toHaveLength(1)
    expect(r.add[0]).toMatchObject({
      type: 'transfer',
      accountId: 'card',
      toAccountId: 'jar',
      amount: 50000,
      externalId: 'mono:o|mono:in',
    })
    expect(r.transfers).toBe(1)
  })

  it('joins with the half imported in an earlier sync', () => {
    const earlier = tx({
      id: 'half',
      source: 'monobank',
      externalId: 'mono:o',
      amount: 50000,
      categoryId: 'c-other',
    })
    const r = planImport(
      [{ monoId: 'jar', items: [item({ id: 'in', amount: 50000, time: T + 20 })] }],
      ctx({ existing: [earlier] }),
    )
    expect(r.add).toHaveLength(0)
    expect(r.update[0]).toMatchObject({
      id: 'half',
      patch: { type: 'transfer', toAccountId: 'jar', externalId: 'mono:o|mono:in' },
    })
  })

  it('skips an operation I already entered by hand and marks it', () => {
    const mine = tx({ id: 'mine', categoryId: 'c-cafe', date: (T + 3600) * 1000 })
    const r = planImport([{ monoId: 'white', items: [item({})] }], ctx({ existing: [mine] }))
    expect(r.add).toHaveLength(0)
    expect(r.matchedManual).toBe(1)
    expect(r.update).toEqual([{ id: 'mine', patch: { externalId: 'mono:i1' } }])
  })

  it('a different amount is not a duplicate', () => {
    const mine = tx({ id: 'mine', amount: 14999 })
    const r = planImport([{ monoId: 'white', items: [item({})] }], ctx({ existing: [mine] }))
    expect(r.add).toHaveLength(1)
  })

  it('ATM withdrawal becomes a transfer to the only cash wallet', () => {
    const r = planImport(
      [{ monoId: 'white', items: [item({ mcc: 6011, description: 'Банкомат' })] }],
      ctx(),
    )
    expect(r.add[0]).toMatchObject({ type: 'transfer', accountId: 'card', toAccountId: 'cash' })
  })

  it('my learned rule beats the MCC', () => {
    const r = planImport(
      [{ monoId: 'white', items: [item({ description: 'АТБ-Маркет №123' })] }],
      ctx({ rules: { [ruleKey('атб маркет 7')]: 'c-cafe' } }),
    )
    expect(r.add[0].categoryId).toBe('c-cafe')
  })
})

describe('alignedInitial', () => {
  it('makes the app balance equal to the bank balance', () => {
    const txs = [
      tx({ type: 'income', amount: 10000 }),
      tx({ id: 't2', type: 'expense', amount: 3000 }),
      tx({ id: 't3', type: 'transfer', amount: 2000, toAccountId: 'jar' }),
    ]
    // effects: +10000 −3000 −2000 = +5000 → start must be bank − 5000
    expect(alignedInitial('card', 80000, txs)).toBe(75000)
    expect(alignedInitial('jar', 2000, txs)).toBe(0)
  })
})
