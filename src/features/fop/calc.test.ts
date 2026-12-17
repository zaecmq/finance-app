import { describe, expect, it } from 'vitest'
import { SETTING_DEFAULTS, type FopSettings } from '../../shared/db/settings'
import type { Account, Transaction } from '../../shared/db/types'
import {
  epMax,
  esvMonth,
  fopIncome,
  fopPlan,
  fopYear,
  incomeBookCsv,
  limitOf,
  toSetAside,
  vzMonth,
  yearParams,
} from './calc'

const fop = (o: Partial<FopSettings> = {}): FopSettings => ({
  ...SETTING_DEFAULTS.fop,
  enabled: true,
  ...o,
})
const acc = (id: string, isFop: boolean): Account =>
  ({ id, name: id, isFop, currency: 'UAH' }) as Account
let n = 0
const tx = (o: Partial<Transaction>): Transaction =>
  ({
    id: `t${n++}`,
    type: 'income',
    accountId: 'fop',
    amount: 0,
    currency: 'UAH',
    tagIds: [],
    note: '',
    date: new Date(2026, 0, 10).getTime(),
    source: 'manual',
    createdAt: 0,
    updatedAt: 0,
    ...o,
  }) as Transaction
const ids = new Set(['fop'])

describe('year figures', () => {
  it('2026: ЄСВ 1902,34, ВЗ 864,70, ЄП max 332,80 / 1729,40, limits', () => {
    const p = yearParams(2026, fop())
    expect(esvMonth(p)).toBe(1902_34)
    expect(vzMonth(p)).toBe(864_70)
    expect(epMax(1, p)).toBe(332_80)
    expect(epMax(2, p)).toBe(1729_40)
    expect(limitOf(1, p)).toBe(1_444_049_00)
    expect(limitOf(2, p)).toBe(7_211_598_00)
    expect(limitOf(3, p)).toBe(10_091_049_00)
  })
  it('2027: ЄСВ 2100,12, ВЗ 954,60, ЄП max group 1 369,10', () => {
    const p = yearParams(2027, fop())
    expect(esvMonth(p)).toBe(2100_12)
    expect(vzMonth(p)).toBe(954_60)
    expect(epMax(1, p)).toBe(369_10)
  })
  it('an unknown year takes the nearest; overrides win', () => {
    expect(yearParams(2030, fop()).mzp).toBe(9546_00)
    expect(yearParams(2030, fop()).known).toBe(false)
    const p = yearParams(2028, fop({ overrides: { '2028': { mzp: 10000_00, pm: 4000_00 } } }))
    expect(p).toEqual({ mzp: 10000_00, pm: 4000_00, known: true })
  })
})

describe('income', () => {
  it('counts incomes on ФОП accounts only, in UAH at the rate of the day', () => {
    const txs = [
      tx({ amount: 10000_00 }),
      tx({ amount: 500_00, currency: 'USD', fxRate: 41.5 }),
      tx({ amount: 999_00, accountId: 'personal' }),
      tx({ amount: 100_00, fopExclude: true }),
      tx({ amount: 300_00, type: 'expense' }),
      tx({ amount: 700_00, type: 'transfer' }),
      tx({ amount: 50_00, deletedAt: 1 }),
    ]
    expect(fopIncome(txs, ids, 0, Infinity, undefined)).toBe(10000_00 + 20750_00)
  })
  it('limit use and 15 % over the limit (group 1)', () => {
    const y = fopYear({
      s: fop({ group: 1 }),
      txs: [tx({ amount: 1_500_000_00 })],
      fopAccounts: ids,
      rates: undefined,
      year: 2026,
    })
    expect(y.excess).toBe(55_951_00)
    expect(y.excessTax).toBe(8_392_65)
    expect(y.used).toBeGreaterThan(1)
  })
})

describe('plan', () => {
  const now = new Date(2026, 11, 17).getTime()
  it('group 3: 5 % + 1 % of the quarter income, due 50 days after; ЄСВ by the 20th', () => {
    const s = fop({ group: 3, since: new Date(2026, 9, 1).getTime() })
    const txs = [tx({ amount: 100_000_00, date: new Date(2026, 10, 5).getTime() })]
    const { obligations, declarations } = fopPlan({
      s,
      txs,
      fopAccounts: ids,
      rates: undefined,
      years: [2026],
      now,
    })
    const ep = obligations.find((o) => o.id === 'ep:2026-Q4')!
    expect(ep.amount).toBe(5_000_00)
    expect(new Date(ep.due)).toEqual(new Date(2027, 1, 19))
    expect(obligations.find((o) => o.id === 'vz:2026-Q4')!.amount).toBe(1_000_00)
    const esv = obligations.find((o) => o.id === 'esv:2026-Q4')!
    expect(esv.amount).toBe(5707_02)
    expect(new Date(esv.due)).toEqual(new Date(2027, 0, 20))
    expect(esv.status).toBe('due')
    // nothing before tracking started
    expect(obligations.some((o) => o.period === '2026-Q3')).toBe(false)
    expect(new Date(declarations[0]!.due)).toEqual(new Date(2027, 1, 9))
  })
  it('VAT payer: 3 %', () => {
    const { obligations } = fopPlan({
      s: fop({ group: 3, vat: true, esvExempt: true, since: 0 }),
      txs: [tx({ amount: 100_000_00, date: new Date(2026, 10, 5).getTime() })],
      fopAccounts: ids,
      rates: undefined,
      years: [2026],
      now,
    })
    expect(obligations.find((o) => o.id === 'ep:2026-Q4')!.amount).toBe(3_000_00)
    expect(obligations.some((o) => o.kind === 'esv')).toBe(false)
  })
  it('group 2: monthly ЄП + ВЗ by the 20th; a payment marks it paid; overdue when missed', () => {
    const s = fop({ group: 2, since: new Date(2026, 10, 1).getTime() })
    const txs = [
      tx({
        type: 'expense',
        amount: 1729_40,
        fopTax: 'ep',
        fopPeriod: '2026-12',
        date: new Date(2026, 11, 3).getTime(),
      }),
    ]
    const { obligations, declarations } = fopPlan({
      s,
      txs,
      fopAccounts: ids,
      rates: undefined,
      years: [2026],
      now,
    })
    const dec = obligations.find((o) => o.id === 'ep:2026-12')!
    expect(dec.status).toBe('paid')
    expect(new Date(dec.due)).toEqual(new Date(2026, 11, 20))
    expect(obligations.find((o) => o.id === 'vz:2026-12')!.status).toBe('due')
    expect(obligations.find((o) => o.id === 'ep:2026-11')!.status).toBe('overdue')
    expect(new Date(declarations[0]!.due)).toEqual(new Date(2027, 2, 1))
    // to set aside: Nov ЄП + ВЗ, Dec ВЗ, ЄСВ Q4
    expect(toSetAside(obligations)).toBe(1729_40 + 864_70 * 2 + 5707_02)
  })
  it('own monthly tax for groups 1–2', () => {
    const { obligations } = fopPlan({
      s: fop({ group: 1, monthlyTax: 200_00, since: new Date(2026, 11, 1).getTime() }),
      txs: [],
      fopAccounts: ids,
      rates: undefined,
      years: [2026],
      now,
    })
    expect(obligations.find((o) => o.id === 'ep:2026-12')!.amount).toBe(200_00)
  })
})

describe('income book', () => {
  it('a CSV line per income with a total', () => {
    const csv = incomeBookCsv({
      txs: [
        tx({ amount: 1234_50, note: 'Оплата; рахунок 5', date: new Date(2026, 2, 1).getTime() }),
        tx({ amount: 100_00, currency: 'USD', fxRate: 41.5, date: new Date(2026, 2, 2).getTime() }),
      ],
      accounts: [acc('fop', true)],
      fopAccounts: ids,
      rates: undefined,
      year: 2026,
      headers: ['Дата', 'Сума', 'Валюта', 'У валюті', 'Курс', 'Рахунок', 'Опис'],
    })
    const lines = csv.split('\r\n')
    expect(lines[1]).toBe('01.03.2026;1234,50;UAH;;;fop;"Оплата; рахунок 5"')
    expect(lines[2]).toBe('02.03.2026;4150,00;USD;100;41,5;fop;')
    expect(lines[3]).toBe(';5384,50')
  })
})
