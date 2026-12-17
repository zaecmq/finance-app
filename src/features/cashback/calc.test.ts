import { describe, expect, it } from 'vitest'
import type { Account, Transaction } from '../../shared/db/types'
import { afterTax, cashbackByCard } from './calc'

const base = { createdAt: 0, updatedAt: 0 }
const acc = (id: string, extra: Partial<Account> = {}): Account => ({
  ...base,
  id,
  name: id,
  type: 'bank_card',
  currency: 'UAH',
  icon: 'card',
  color: '#000',
  initialBalance: 0,
  includeInTotal: true,
  archived: false,
  order: 0,
  ...extra,
})
const tx = (extra: Partial<Transaction>): Transaction => ({
  ...base,
  id: Math.random().toString(36),
  type: 'expense',
  accountId: 'mono',
  amount: 1000_00,
  currency: 'UAH',
  tagIds: [],
  note: '',
  date: 1,
  source: 'manual',
  ...extra,
})

describe('cashback per card', () => {
  it('adds up per card and subtracts withdrawals', () => {
    const list = cashbackByCard(
      [acc('mono'), acc('privat'), acc('cash')],
      [
        tx({ cashback: 60_00 }),
        tx({ cashback: 55_50 }),
        tx({ accountId: 'privat', cashback: 30_00 }),
        tx({
          type: 'income',
          accountId: 'cash',
          amount: 50_00,
          cashbackFrom: 'mono',
          cashbackGross: 50_00,
        }),
      ],
      new Set(),
    )
    const mono = list.find((c) => c.account.id === 'mono')!
    expect(mono.earned).toBe(115_50)
    expect(mono.available).toBe(65_50)
    expect(mono.canWithdraw).toBe(false)
    expect(list.find((c) => c.account.id === 'privat')!.available).toBe(30_00)
    expect(list.some((c) => c.account.id === 'cash')).toBe(false)
  })

  it('min threshold, tax and the bank’s own withdrawals', () => {
    const [mono] = cashbackByCard(
      [acc('mono', { cashbackTax: 23, cashbackMin: 100_00, cashbackAdjust: 10_00 })],
      [
        tx({ cashback: 300_00 }),
        // the bank paid 77 ₴ net → 100 ₴ gross at 23 %
        tx({ type: 'income', amount: 77_00, source: 'monobank', categoryId: 'cb' }),
      ],
      new Set(['cb']),
    )
    expect(mono.withdrawn).toBe(100_00)
    expect(mono.available).toBe(210_00)
    expect(mono.canWithdraw).toBe(true)
    expect(afterTax(210_00, 23)).toBe(161_70)
    expect(afterTax(100_00, 0)).toBe(100_00)
  })
})
