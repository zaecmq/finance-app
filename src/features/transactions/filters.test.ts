import { describe, expect, it } from 'vitest'
import type { Account, Category, Tag, Transaction } from '../../shared/db/types'
import { activeFilterCount, filterTransactions, type FilterContext } from './filters'

const cats = [
  { id: 'cafe', name: 'Кафе', kind: 'expense' },
  { id: 'coffee', name: 'Кава', kind: 'expense', parentId: 'cafe' },
  { id: 'taxi', name: 'Таксі', kind: 'expense' },
] as Category[]
const ctx: FilterContext = {
  accounts: new Map([
    ['mono', { id: 'mono', name: 'Mono' } as Account],
    ['cash', { id: 'cash', name: 'Готівка' } as Account],
  ]),
  categories: new Map(cats.map((c) => [c.id, c])),
  tags: new Map([['trip', { id: 'trip', name: 'Відпустка' } as Tag]]),
  categoryName: (c) => c.name,
}
const tx = (id: string, p: Partial<Transaction>) =>
  ({
    id,
    type: 'expense',
    accountId: 'mono',
    amount: 1000,
    currency: 'UAH',
    tagIds: [],
    note: '',
    date: 10,
    ...p,
  }) as Transaction

const all = [
  tx('1', { categoryId: 'coffee', amount: 6000, note: 'лате' }),
  tx('2', { categoryId: 'taxi', amount: 15000, accountId: 'cash', date: 20 }),
  tx('3', { categoryId: 'cafe', amount: 50000, tagIds: ['trip'], date: 30 }),
  tx('4', { type: 'transfer', accountId: 'mono', toAccountId: 'cash', amount: 100000, date: 40 }),
  tx('5', { categoryId: 'taxi', deletedAt: 1 }),
]
const ids = (f: Parameters<typeof filterTransactions>[1]) =>
  filterTransactions(all, f, ctx).map((t) => t.id)

describe('filterTransactions', () => {
  it('hides deleted', () => expect(ids({})).toEqual(['1', '2', '3', '4']))
  it('category includes subcategories', () =>
    expect(ids({ categoryId: 'cafe' })).toEqual(['1', '3']))
  it('account matches both sides of a transfer', () =>
    expect(ids({ accountId: 'cash' })).toEqual(['2', '4']))
  it('type, tag, dates, amounts', () => {
    expect(ids({ type: 'transfer' })).toEqual(['4'])
    expect(ids({ tagId: 'trip' })).toEqual(['3'])
    expect(ids({ from: 20, to: 40 })).toEqual(['2', '3'])
    expect(ids({ minAmount: 10000, maxAmount: 60000 })).toEqual(['2', '3'])
  })
  it('text search over note, category (incl. parent), account and tags', () => {
    expect(ids({ text: 'лате' })).toEqual(['1'])
    expect(ids({ text: 'кафе' })).toEqual(['1', '3'])
    expect(ids({ text: 'готівка' })).toEqual(['2', '4'])
    expect(ids({ text: 'відпустка' })).toEqual(['3'])
  })
  it('counts active filters', () =>
    expect(activeFilterCount({ text: 'x', type: 'expense', from: 1 })).toBe(2))
})
