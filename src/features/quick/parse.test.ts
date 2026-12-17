import { describe, expect, it } from 'vitest'
import { DEFAULT_CATEGORIES } from '../../shared/db/seed'
import { learnWords, noteWords, parseQuick, parseQuickLine, type QuickContext } from './parse'
import { prepareSpoken } from '../voice/words'

const categories = DEFAULT_CATEGORIES.map((c) => ({
  id: c.key,
  name: c.key,
  builtinKey: c.key,
  kind: c.kind,
}))
categories.push({ id: 'gym', name: 'Спортзал', builtinKey: undefined as never, kind: 'expense' })

const accounts = [
  {
    id: 'mono',
    name: 'Monobank Black',
    currency: 'UAH',
    type: 'bank_card' as const,
    bank: 'monobank' as const,
    archived: false,
  },
  {
    id: 'privat',
    name: 'Приват Універсальна',
    currency: 'UAH',
    type: 'bank_card' as const,
    bank: 'privatbank' as const,
    archived: false,
  },
  { id: 'cash', name: 'Готівка', currency: 'UAH', type: 'cash' as const, archived: false },
  { id: 'cashusd', name: 'Долари вдома', currency: 'USD', type: 'cash' as const, archived: false },
  {
    id: 'jar',
    name: 'Банка на машину',
    currency: 'UAH',
    type: 'bank_jar' as const,
    bank: 'monobank' as const,
    archived: false,
  },
]

const NOW = new Date(2026, 11, 15, 12, 0).getTime()
const ctx: QuickContext = {
  accounts,
  categories,
  learned: {},
  defaultAccountId: 'mono',
  rates: { USD: 42, EUR: 48, USDT: 42 },
  now: NOW,
}

describe('quick text input', () => {
  it('кава 60 → expense, café, default account', () => {
    const d = parseQuickLine('кава 60', ctx)!
    expect(d).toMatchObject({
      type: 'expense',
      amount: 6000,
      currency: 'UAH',
      categoryId: 'cafe',
      accountId: 'mono',
      note: 'Кава',
    })
  })

  it('таксі 150 моно / приват / готівка pick the account', () => {
    expect(parseQuickLine('таксі 150 моно', ctx)).toMatchObject({
      categoryId: 'transport',
      accountId: 'mono',
      amount: 15000,
      note: 'Таксі',
    })
    expect(parseQuickLine('таксі 150 приват', ctx)).toMatchObject({ accountId: 'privat' })
    expect(parseQuickLine('продукти 640 готівкою', ctx)).toMatchObject({
      accountId: 'cash',
      categoryId: 'groceries',
    })
  })

  it('зп 25 000 → income, salary, spaces inside the number', () => {
    expect(parseQuickLine('зп 25 000', ctx)).toMatchObject({
      type: 'income',
      amount: 2_500_000,
      categoryId: 'salary',
    })
  })

  it('+500 кешбек → income, cashback', () => {
    expect(parseQuickLine('+500 кешбек', ctx)).toMatchObject({
      type: 'income',
      amount: 50_000,
      categoryId: 'cashback',
    })
  })

  it('"+" makes income even with an unknown word', () => {
    expect(parseQuickLine('+1200 Олег повернув', ctx)).toMatchObject({
      type: 'income',
      amount: 120_000,
    })
  })

  it('50$ готівка обмін → exchange UAH → USD cash at the rate', () => {
    const d = parseQuickLine('50$ готівка обмін', ctx)!
    expect(d).toMatchObject({
      type: 'transfer',
      accountId: 'mono',
      toAccountId: 'cashusd',
      toAmount: 5000,
      amount: 210_000,
    })
  })

  it('зняв 1000 моно → withdraw to cash', () => {
    expect(parseQuickLine('зняв 1000 моно', ctx)).toMatchObject({
      type: 'transfer',
      accountId: 'mono',
      toAccountId: 'cash',
      amount: 100_000,
    })
  })

  it('two accounts → transfer from the first to the second', () => {
    expect(parseQuickLine('моно банка 2000', ctx)).toMatchObject({
      type: 'transfer',
      accountId: 'mono',
      toAccountId: 'jar',
      amount: 200_000,
    })
  })

  it('a number with currency in another currency is converted, original kept', () => {
    const d = parseQuickLine('netflix 10$', ctx)!
    // no USD card → default UAH account, converted by the rate
    expect(d).toMatchObject({
      accountId: 'mono',
      currency: 'UAH',
      amount: 42_000,
      categoryId: 'subscriptions',
    })
    expect(d.converted).toEqual({ amount: 1000, currency: 'USD' })
  })

  it('1,5к and 60 грн', () => {
    expect(parseQuickLine('ноутбук 1,5к', ctx)).toMatchObject({
      amount: 150_000,
      categoryId: 'tech',
    })
    expect(parseQuickLine('60 грн кава', ctx)).toMatchObject({ amount: 6000, note: 'Кава' })
  })

  it('вчора moves the date one day back', () => {
    const d = parseQuickLine('продукти 300 вчора', ctx)!
    expect(new Date(d.date).getDate()).toBe(14)
    expect(d.note).toBe('Продукти')
  })

  it('user category names work (Спортзал)', () => {
    expect(parseQuickLine('спортзал 800', ctx)).toMatchObject({ categoryId: 'gym' })
  })

  it('learned words win over built-in ones', () => {
    const learned = learnWords({}, ['кава'], 'groceries')
    expect(parseQuickLine('кава 250', { ...ctx, learned })).toMatchObject({
      categoryId: 'groceries',
    })
  })

  it('no amount → null; several lines', () => {
    expect(parseQuickLine('просто текст', ctx)).toBeNull()
    const list = parseQuick('кава 60\nтаксі 150; зп 1000', ctx)
    expect(list.map((d) => d?.categoryId)).toEqual(['cafe', 'transport', 'salary'])
  })

  it('unknown word → expense without a category', () => {
    expect(parseQuickLine('щось 99', ctx)).toMatchObject({
      type: 'expense',
      amount: 9900,
      categoryId: undefined,
      note: 'Щось',
    })
  })
})

describe('new categories', () => {
  const full = DEFAULT_CATEGORIES.map((c) => ({
    id: c.key,
    name: c.key,
    builtinKey: c.key,
    kind: c.kind,
  }))
  const c2 = { ...ctx, categories: full }
  it.each([
    ['барбер 400', 'beauty'],
    ['бензин 1500', 'car'],
    ['спортзал 800', 'sport'],
    ['корм коту 300', 'pets'],
    ['донат зсу 500', 'charity'],
    ['котлета 90', undefined],
    ['епіцентр 1200', 'home'],
    ['стипендія 2000', 'scholarship'],
    ['продав навушники 1500', 'sale'],
    ['таксі 150', 'transport'],
  ])('%s → %s', (text, key) => {
    expect(parseQuickLine(text, c2)?.categoryId).toBe(key)
  })
})

describe('learning', () => {
  it('another form of a learned word still matches', () => {
    const learned = learnWords({}, ['барбер'], 'health')
    expect(parseQuickLine('барбера 400', { ...ctx, learned })?.categoryId).toBe('health')
    expect(parseQuickLine('барбершоп 400', { ...ctx, learned })?.categoryId).toBe('health')
  })
  it('noteWords: short notes only', () => {
    expect(noteWords('Барбер')).toEqual(['барбер'])
    expect(noteWords('Кава з Олегом')).toEqual(['кава', 'олегом'])
    expect(noteWords('дуже довга нотатка про щось важливе')).toEqual([])
  })
})

describe('cashback in quick / voice input', () => {
  const cat = (key: string) => ctx.categories.find((c) => c.builtinKey === key)?.id

  it('кава 60 кешбек 3 → one expense with cashback', () => {
    const d = parseQuickLine('кава 60 кешбек 3', ctx)!
    expect(d.type).toBe('expense')
    expect(d.amount).toBe(6000)
    expect(d.cashback).toBe(300)
    expect(d.categoryId).toBe(cat('cafe'))
    expect(d.note).toBe('Кава')
  })

  it('cashback word before the amount and with "грн"', () => {
    const d = parseQuickLine('таксі моно 150 і ще кешбек 4,5 грн', ctx)!
    expect(d.amount).toBe(15000)
    expect(d.cashback).toBe(450)
    expect(d.categoryId).toBe(cat('transport'))
  })

  it('spoken "кава 60 і ще кешбек 3" → cashback joins the coffee', () => {
    const list = parseQuick(prepareSpoken('кава шістдесят і ще кешбек три'), ctx)
    expect(list).toHaveLength(1)
    expect(list[0]!.amount).toBe(6000)
    expect(list[0]!.cashback).toBe(300)
  })

  it('"+500 кешбек" alone is still a cashback income', () => {
    const d = parseQuickLine('+500 кешбек', ctx)!
    expect(d.type).toBe('income')
    expect(d.cashback).toBeUndefined()
    expect(d.categoryId).toBe(cat('cashback'))
  })
})
