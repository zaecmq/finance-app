import { afterEach, describe, expect, it } from 'vitest'
import { FinanceDB } from '../../shared/db/db'
import { ensureSeed } from '../../shared/db/seed'
import { computeBalances } from '../accounts/balances'
import { fillDemoData } from './demo'

let db: FinanceDB
afterEach(() => db?.delete())

describe('demo data + seed', () => {
  it('seeds categories once and creates consistent demo data', async () => {
    db = new FinanceDB('demo-1')
    await ensureSeed(db, (k) => k)
    await ensureSeed(db, (k) => k)
    expect(await db.categories.count()).toBe(38)

    await fillDemoData(db, new Date(2026, 11, 14, 23))
    const accounts = await db.accounts.toArray()
    const txs = await db.transactions.toArray()
    expect(accounts).toHaveLength(4)
    expect(txs.length).toBeGreaterThan(80)
    const ids = new Set(accounts.map((a) => a.id))
    expect(txs.every((t) => ids.has(t.accountId))).toBe(true)
    const balances = computeBalances(accounts, txs)
    for (const v of balances.values()) expect(Number.isSafeInteger(v)).toBe(true)
  })
})

describe('demo balances', () => {
  it('no demo account goes negative at the end', async () => {
    db = new FinanceDB('demo-2')
    await ensureSeed(db, (k) => k)
    await fillDemoData(db, new Date(2026, 11, 14, 23))
    const b = computeBalances(await db.accounts.toArray(), await db.transactions.toArray())
    for (const v of b.values()) expect(v).toBeGreaterThanOrEqual(0)
  })
})
