import { describe, expect, it } from 'vitest'
import type { Account, Category } from '../../shared/db/types'
import {
  itemToDraft,
  receiptCategories,
  receiptDrafts,
  type AiContext,
  type AiReceipt,
} from './smartInput'

const acc = (id: string, currency = 'UAH') =>
  ({ id, name: id, currency, archived: false }) as Account
const cat = (id: string, kind: 'expense' | 'income') => ({ id, name: id, kind }) as Category
const ctx: AiContext = {
  accounts: [acc('mono'), acc('cash'), acc('usd', 'USD')],
  categories: [cat('food', 'expense'), cat('home', 'expense'), cat('salary', 'income')],
  catName: (c) => c.name,
  defaultAccountId: 'mono',
  rates: { USD: 41.5 },
  lang: 'uk',
  now: new Date(2026, 11, 17, 15, 0).getTime(),
}

describe('AI items → drafts', () => {
  it('checks ids, converts currency, keeps cashback', () => {
    const d = itemToDraft(
      {
        type: 'expense',
        amount: '60,5',
        categoryId: 'food',
        accountId: 'nope',
        cashback: 3,
        note: 'кава',
      },
      ctx,
    )!
    expect(d).toMatchObject({
      accountId: 'mono',
      amount: 6050,
      currency: 'UAH',
      categoryId: 'food',
      cashback: 300,
    })
    const u = itemToDraft({ type: 'expense', amount: 10, currency: 'USD', accountId: 'cash' }, ctx)!
    expect(u).toMatchObject({ amount: 41500, converted: { amount: 1000, currency: 'USD' } })
  })
  it('a category of the wrong kind is dropped; no amount → nothing', () => {
    expect(
      itemToDraft({ type: 'income', amount: 100, categoryId: 'food' }, ctx)!.categoryId,
    ).toBeUndefined()
    expect(itemToDraft({ type: 'expense', amount: 0 }, ctx)).toBeNull()
  })
  it('dates: given day or now', () => {
    expect(new Date(itemToDraft({ amount: 1, date: '2026-12-16' }, ctx)!.date).getDate()).toBe(16)
    expect(itemToDraft({ amount: 1 }, ctx)!.date).toBe(ctx.now)
  })
})

describe('receipt', () => {
  const r: AiReceipt = {
    kind: 'receipt',
    store: 'АТБ',
    total: 450,
    currency: 'UAH',
    categoryId: 'food',
    items: [
      { name: 'Хліб', amount: 30, categoryId: 'food' },
      { name: 'Сир', amount: 300, categoryId: 'food' },
      { name: 'Порошок', amount: 140, categoryId: 'home' },
    ],
  }
  it('one operation for the whole sum', () => {
    const d = receiptDrafts(r, false, ctx)
    expect(d).toHaveLength(1)
    expect(d[0]).toMatchObject({ amount: 45000, categoryId: 'food', note: 'АТБ' })
  })
  it('split by category, discount spread so parts add up to the total', () => {
    expect(receiptCategories(r)).toBe(2)
    const d = receiptDrafts(r, true, ctx)
    expect(d.map((x) => x.categoryId)).toEqual(['food', 'home'])
    expect(d.reduce((s, x) => s + x.amount, 0)).toBe(45000)
    expect(d[0]!.amount).toBe(31596)
    expect(d[1]!.note).toBe('АТБ · Порошок')
  })
})
