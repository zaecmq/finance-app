import { describe, expect, it } from 'vitest'
import type { Account, Transaction } from '../../shared/db/types'
import { computeBalances, totalIn } from './balances'

const acc = (id: string, currency: string, initialBalance = 0, extra: Partial<Account> = {}) =>
  ({
    id,
    currency,
    initialBalance,
    includeInTotal: true,
    archived: false,
    deletedAt: null,
    ...extra,
  }) as Account

let n = 0
const tx = (p: Partial<Transaction>) =>
  ({
    id: `t${n++}`,
    tagIds: [],
    note: '',
    date: 0,
    source: 'manual',
    deletedAt: null,
    ...p,
  }) as Transaction

describe('computeBalances', () => {
  it('applies incomes, expenses and transfers with conversion', () => {
    const accounts = [acc('card', 'UAH', 100000), acc('usd', 'USD', 0), acc('cash', 'UAH')]
    const txs = [
      tx({ type: 'income', accountId: 'card', amount: 2500000, currency: 'UAH' }),
      tx({ type: 'expense', accountId: 'card', amount: 6000, currency: 'UAH' }),
      tx({
        type: 'transfer',
        accountId: 'card',
        toAccountId: 'cash',
        amount: 50000,
        currency: 'UAH',
      }),
      tx({
        type: 'transfer',
        accountId: 'card',
        toAccountId: 'usd',
        amount: 415000,
        currency: 'UAH',
        toAmount: 10000,
      }),
      tx({ type: 'expense', accountId: 'card', amount: 999999, currency: 'UAH', deletedAt: 5 }),
    ]
    const b = computeBalances(accounts, txs)
    expect(b.get('card')).toBe(100000 + 2500000 - 6000 - 50000 - 415000)
    expect(b.get('cash')).toBe(50000)
    expect(b.get('usd')).toBe(10000)
  })
})

describe('totalIn', () => {
  it('converts and skips excluded/archived accounts', () => {
    const accounts = [
      acc('a', 'UAH'),
      acc('b', 'USD'),
      acc('c', 'UAH', 0, { includeInTotal: false }),
      acc('d', 'UAH', 0, { archived: true }),
      acc('e', 'PLN'),
    ]
    const balances = new Map([
      ['a', 100000],
      ['b', 10000],
      ['c', 999],
      ['d', 999],
      ['e', 500],
    ])
    const r = totalIn('UAH', accounts, balances, { UAH: 1, USD: 40 })
    expect(r.total).toBe(100000 + 400000)
    expect(r.missing).toEqual(['PLN'])
  })
})
