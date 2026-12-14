import { afterEach, describe, expect, it } from 'vitest'
import { FinanceDB } from '../../shared/db/db'
import { addOrStack, planStacking, stackDuplicates } from './stack'
import type { BondHolding, CryptoHolding, Holding } from './types'

const base = { platform: '', note: '', order: 0, archived: false, updatedAt: 0, deletedAt: null }
const zec = (id: string, qty: string, avg: number, createdAt: number): CryptoHolding => ({
  ...base,
  id,
  createdAt,
  kind: 'crypto',
  name: 'Zcash',
  currency: 'USD',
  coinId: 'zcash',
  symbol: 'zec',
  quantity: qty,
  avgPrice: avg,
})
const bond = (
  id: string,
  qty: number,
  price: number,
  createdAt: number,
  isin = 'UA4000227045',
): BondHolding => ({
  ...base,
  id,
  createdAt,
  kind: 'bond',
  name: 'ОВДП',
  currency: 'UAH',
  isin,
  quantity: qty,
  nominal: 100_000,
  price,
  purchaseDate: createdAt,
  couponRate: 16,
  couponsPerYear: 2,
  maturityDate: 2_000_000_000_000,
  couponDates: [],
  taxRate: 0,
})

describe('planStacking', () => {
  it('merges the same coin into the oldest row', () => {
    const plans = planStacking([
      zec('a', '1', 700, 1),
      zec('b', '33', 600, 2),
      bond('x', 1, 100_000, 3),
    ])
    expect(plans).toHaveLength(1)
    const keep = plans[0].keep as CryptoHolding
    expect(keep.id).toBe('a')
    expect(keep.quantity).toBe('34')
    expect(keep.avgPrice).toBeCloseTo((700 + 33 * 600) / 34)
    expect(keep.lots).toHaveLength(2)
    expect(plans[0].remove).toEqual(['b'])
  })

  it('merges bonds with the same ISIN but not different ones', () => {
    const plans = planStacking([
      bond('a', 10, 98_000, 1),
      bond('b', 5, 99_000, 2),
      bond('c', 3, 100_000, 3, 'UA999'),
    ])
    expect(plans).toHaveLength(1)
    const keep = plans[0].keep as BondHolding
    expect(keep.quantity).toBe(15)
    expect(keep.lots?.map((l) => l.qty)).toEqual([10, 5])
  })

  it('ignores archived positions', () => {
    expect(
      planStacking([zec('a', '1', 1, 1), { ...zec('b', '1', 1, 2), archived: true }] as Holding[]),
    ).toEqual([])
  })
})

let db: FinanceDB
afterEach(() => db?.delete())

describe('database stacking', () => {
  it('adding the same coin again stacks it; old duplicates get merged', async () => {
    db = new FinanceDB('stack-1')
    await db.holdings.bulkAdd([zec('a', '1', 700, 1), zec('b', '33', 600, 2)])
    expect(await stackDuplicates(db)).toBe(1)
    const { id, stackedInto } = await addOrStack(db, {
      ...zec('ignored', '2', 500, 3),
      lots: [{ qty: '2', cost: 1000 }],
    })
    expect(stackedInto).toBe('Zcash')
    const live = (await db.holdings.toArray()).filter((h) => !h.deletedAt) as CryptoHolding[]
    expect(live).toHaveLength(1)
    expect(live[0].id).toBe(id)
    expect(live[0].quantity).toBe('36')
    expect(live[0].lots).toHaveLength(3)
  })
})
