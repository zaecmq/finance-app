import { afterEach, describe, expect, it } from 'vitest'
import { FinanceDB, notDeleted, softDelete, type NewEntity } from './db'
import type { Account, BaseEntity } from './types'
import type { Table } from 'dexie'

let db: FinanceDB

afterEach(async () => {
  await db?.delete()
})

const card: NewEntity<Account> = {
  name: 'Mono чорна',
  type: 'bank_card',
  currency: 'UAH',
  bank: 'monobank',
  icon: 'credit-card',
  color: '#8B5CF6',
  initialBalance: 0,
  includeInTotal: true,
  archived: false,
  order: 0,
}

describe('FinanceDB', () => {
  it('fills id and timestamps automatically', async () => {
    db = new FinanceDB('test-1')
    const id = await db.accounts.add(card as Account)
    const row = await db.accounts.get(id)
    expect(row?.id).toMatch(/^[0-9a-f-]{36}$/)
    expect(row?.createdAt).toBeTypeOf('number')
    expect(row?.updatedAt).toBe(row?.createdAt)
    expect(row?.deletedAt).toBeNull()
  })

  it('bumps updatedAt on change and soft-deletes', async () => {
    db = new FinanceDB('test-2')
    const id = await db.accounts.add({ ...card, createdAt: 1, updatedAt: 1 } as Account)
    await db.accounts.update(id, { name: 'Готівка' })
    const updated = await db.accounts.get(id)
    expect(updated?.updatedAt).toBeGreaterThan(1)

    await softDelete(db.accounts as unknown as Table<BaseEntity, string>, id)
    const all = await db.accounts.toArray()
    expect(all).toHaveLength(1)
    expect(all.filter(notDeleted)).toHaveLength(0)
  })
})
