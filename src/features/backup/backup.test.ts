import { afterEach, describe, expect, it } from 'vitest'
import { FinanceDB } from '../../shared/db/db'
import type { Account, Transaction } from '../../shared/db/types'
import {
  BackupError,
  clearAll,
  exportData,
  importData,
  transactionsToCsv,
  validateBackup,
} from './backup'

let db: FinanceDB
afterEach(() => db?.delete())

const account = {
  name: 'Mono',
  type: 'bank_card',
  currency: 'UAH',
  icon: 'credit-card',
  color: '#8B5CF6',
  initialBalance: 0,
  includeInTotal: true,
  archived: false,
  order: 0,
} as unknown as Account

describe('backup', () => {
  it('export → import round-trip restores the same data', async () => {
    db = new FinanceDB('backup-1')
    const accId = await db.accounts.add(account)
    await db.transactions.add({
      type: 'expense',
      accountId: accId,
      amount: 6000,
      currency: 'UAH',
      tagIds: [],
      note: 'кава',
      date: 1,
      source: 'manual',
    } as unknown as Transaction)
    await db.settings.put({ key: 'rates.source', value: 'mono', updatedAt: 1 })
    const b = await exportData(db)
    const json = JSON.parse(JSON.stringify(b))

    await clearAll(db)
    expect(await db.accounts.count()).toBe(0)

    await importData(db, validateBackup(json, db.verno))
    expect(await db.accounts.get(accId)).toMatchObject({ name: 'Mono' })
    expect((await db.transactions.toArray())[0].note).toBe('кава')
    expect((await db.settings.get('rates.source'))?.value).toBe('mono')
  })

  it('rejects foreign or newer files', () => {
    expect(() => validateBackup({ foo: 1 }, 1)).toThrow(BackupError)
    expect(() => validateBackup({ app: 'finance-app', schemaVersion: 99, data: {} }, 1)).toThrow(
      'newerVersion',
    )
    expect(() =>
      validateBackup(
        {
          app: 'finance-app',
          schemaVersion: 1,
          data: { accounts: [{}], transactions: [], categories: [], tags: [], settings: [] },
        },
        1,
      ),
    ).toThrow('broken')
  })
})

describe('transactionsToCsv', () => {
  it('builds Excel-friendly CSV', () => {
    const csv = transactionsToCsv(
      [
        {
          id: '1',
          type: 'expense',
          accountId: 'a',
          amount: 6050,
          currency: 'UAH',
          tagIds: [],
          note: 'кава; лате',
          date: new Date(2026, 11, 14, 9, 5).getTime(),
          categoryId: 'c',
        } as unknown as Transaction,
      ],
      [{ id: 'a', name: 'Mono' } as Account],
      [{ id: 'c', name: 'Кафе' } as never],
      [],
      {
        header: ['Дата', 'Тип'],
        type: { expense: 'Витрата', income: 'Дохід', transfer: 'Переказ' },
        categoryName: (c) => c.name,
      },
    )
    expect(csv.startsWith('﻿Дата;Тип')).toBe(true)
    expect(csv).toContain('2026-12-14 09:05;Витрата;Mono;;Кафе;;-60,5;UAH;;;"кава; лате"')
  })
})
