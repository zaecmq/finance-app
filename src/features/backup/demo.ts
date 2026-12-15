import { addDays, addMonths, startOfDay } from 'date-fns'
import type { FinanceDB } from '../../shared/db/db'
import type { Account, Tag, Transaction } from '../../shared/db/types'
import type { Holding } from '../savings/types'
import type { Debt, Loan, Recurring } from '../payments/types'
import type { Goal } from '../goals/types'
import type { Wish } from '../wishlist/types'
import { newId } from '../../shared/lib/id'

/** Small deterministic random generator so demo data looks the same every time. */
function rng(seed: number) {
  let s = seed
  return () => {
    s = (s * 1664525 + 1013904223) % 4294967296
    return s / 4294967296
  }
}

/** Fills the database with ~2 months of realistic test data (adds to existing data). */
export async function fillDemoData(db: FinanceDB, now = new Date()): Promise<void> {
  const cats = await db.categories.toArray()
  const byKey = (k: string) => cats.find((c) => c.builtinKey === k && !c.deletedAt)?.id
  const rand = rng(42)
  const pick = <T>(arr: T[]) => arr[Math.floor(rand() * arr.length)]
  const between = (a: number, b: number) => Math.round(a + rand() * (b - a))

  const acc = (p: Partial<Account>, order: number): Account =>
    ({
      id: newId(),
      icon: 'credit-card',
      color: '#8B5CF6',
      includeInTotal: true,
      archived: false,
      initialBalance: 0,
      order: 100 + order,
      ...p,
    }) as Account

  const card = acc(
    {
      name: 'Mono біла',
      type: 'bank_card',
      bank: 'monobank',
      currency: 'UAH',
      initialBalance: 1250000,
    },
    0,
  )
  const cash = acc(
    {
      name: 'Готівка',
      type: 'cash',
      currency: 'UAH',
      icon: 'banknote',
      color: '#22C55E',
      initialBalance: 230000,
    },
    1,
  )
  const usd = acc(
    {
      name: 'Mono USD',
      type: 'bank_card',
      bank: 'monobank',
      currency: 'USD',
      icon: 'wallet',
      color: '#3B82F6',
      initialBalance: 50000,
    },
    2,
  )
  const jar = acc(
    {
      name: 'Банка «Подушка»',
      type: 'bank_jar',
      bank: 'monobank',
      currency: 'UAH',
      icon: 'piggy-bank',
      color: '#F59E0B',
      initialBalance: 3000000,
    },
    3,
  )

  const tagTrip: Tag = { id: newId(), name: 'Подорож', color: '#06B6D4' } as Tag
  const tagHome: Tag = { id: newId(), name: 'Дім', color: '#A78BFA' } as Tag

  const txs: Transaction[] = []
  const add = (p: Partial<Transaction>) =>
    txs.push({
      id: newId(),
      tagIds: [],
      note: '',
      source: 'manual',
      currency: 'UAH',
      accountId: card.id,
      ...p,
    } as Transaction)

  const today = startOfDay(now)
  for (let i = 62; i >= 0; i--) {
    const day = addDays(today, -i)
    const at = (h: number, m = 0) =>
      new Date(day.getFullYear(), day.getMonth(), day.getDate(), h, m).getTime()
    const dom = day.getDate()
    const weekend = day.getDay() === 0 || day.getDay() === 6

    if (dom === 5 || dom === 20)
      add({
        type: 'income',
        amount: between(1800000, 2400000),
        categoryId: byKey('salary'),
        date: at(10),
        note: 'Зарплата',
      })
    if (dom === 1)
      add({
        type: 'expense',
        amount: 900000,
        categoryId: byKey('rent'),
        date: at(9),
        note: 'Оренда квартири',
        tagIds: [tagHome.id],
      })
    if (dom === 3)
      add({
        type: 'expense',
        amount: between(150000, 260000),
        categoryId: byKey('utilities'),
        date: at(19),
        note: 'Комуналка',
        tagIds: [tagHome.id],
      })
    if (dom === 7)
      add({
        type: 'expense',
        amount: 25000,
        categoryId: byKey('mobile'),
        date: at(8),
        note: 'Київстар',
      })
    if (dom === 12)
      add({
        type: 'expense',
        amount: 29900,
        categoryId: byKey('subscriptions'),
        date: at(8),
        note: 'YouTube Premium',
      })
    if (dom === 15)
      add({
        type: 'transfer',
        amount: 200000,
        toAccountId: jar.id,
        date: at(11),
        note: 'У подушку',
      })
    if (dom === 10 || dom === 24)
      add({
        type: 'transfer',
        amount: 300000,
        toAccountId: cash.id,
        date: at(13),
        note: 'Банкомат',
      })
    if (dom === 25) {
      const uah = 415000
      add({
        type: 'transfer',
        amount: uah,
        toAccountId: usd.id,
        toAmount: 10000,
        date: at(12),
        note: 'Купівля $100',
      })
    }
    if (dom % 9 === 0)
      add({
        type: 'income',
        amount: between(1500, 9000),
        categoryId: byKey('cashback'),
        date: at(21),
        note: 'Кешбек',
      })

    if (rand() < 0.75)
      add({
        type: 'expense',
        amount: between(4500, 9500),
        categoryId: byKey('cafe'),
        date: at(8, 30),
        note: pick(['Кава', 'Лате', 'Капучино']),
      })
    if (rand() < 0.5)
      add({
        type: 'expense',
        amount: between(15000, 120000),
        categoryId: byKey('groceries'),
        date: at(18, 40),
        note: pick(['АТБ', 'Сільпо', 'Novus']),
        accountId: rand() < 0.2 ? cash.id : card.id,
      })
    if (rand() < 0.35)
      add({
        type: 'expense',
        amount: between(8000, 25000),
        categoryId: byKey('transport'),
        date: at(22),
        note: pick(['Uklon', 'Bolt', 'Метро']),
      })
    if (weekend && rand() < 0.6)
      add({
        type: 'expense',
        amount: between(30000, 140000),
        categoryId: pick([byKey('entertainment'), byKey('cafe')]),
        date: at(20),
        note: pick(['Кіно', 'Ресторан', 'Боулінг', 'Піца з друзями']),
      })
    if (rand() < 0.04)
      add({
        type: 'expense',
        amount: between(80000, 400000),
        categoryId: pick([byKey('clothes'), byKey('tech'), byKey('gifts')]),
        date: at(16),
      })
    if (rand() < 0.03)
      add({
        type: 'expense',
        amount: between(30000, 90000),
        categoryId: byKey('health'),
        date: at(13),
        note: 'Аптека',
      })
    if (i === 20)
      add({
        type: 'expense',
        amount: 12000,
        currency: 'USD',
        fxRate: 41.4,
        accountId: usd.id,
        categoryId: byKey('entertainment'),
        date: at(15),
        note: 'Квитки',
        tagIds: [tagTrip.id],
      })
  }

  // savings & investments (Phase 3)
  const h = (p: Partial<Holding>) =>
    ({ id: newId(), note: '', archived: false, order: Date.now(), ...p }) as Holding
  const holdings: Holding[] = [
    h({
      kind: 'deposit',
      name: 'Депозит 16%',
      platform: 'monobank',
      currency: 'UAH',
      principal: 2_000_000,
      rate: 16,
      startDate: addMonths(today, -2).getTime(),
      termMonths: 6,
      capitalization: false,
      payout: 'monthly',
      taxRate: 0.23,
    }),
    h({
      kind: 'bond',
      name: 'Військові облігації',
      platform: 'Дія',
      currency: 'UAH',
      isin: 'UA4000231234',
      quantity: 10,
      nominal: 100_000,
      price: 98_500,
      purchaseDate: addDays(today, -40).getTime(),
      couponRate: 16.5,
      couponsPerYear: 2,
      maturityDate: addMonths(today, 14).getTime(),
      couponDates: [],
      taxRate: 0,
    }),
    h({
      kind: 'bond',
      name: 'Валютні ОВДП',
      platform: 'ICU',
      currency: 'USD',
      isin: 'UA4000229876',
      quantity: 3,
      nominal: 100_000,
      price: 100_200,
      purchaseDate: addDays(today, -75).getTime(),
      couponRate: 4.2,
      couponsPerYear: 2,
      maturityDate: addMonths(today, 9).getTime(),
      couponDates: [],
      taxRate: 0,
    }),
    h({
      kind: 'earn',
      name: 'USDT Earn',
      platform: 'Binance',
      currency: 'USDT',
      amount: 50_000,
      apr: 4,
      startDate: addDays(today, -30).getTime(),
      endDate: null,
      accrual: 'daily',
      compounding: true,
      taxRate: 0,
    }),
    h({
      kind: 'crypto',
      name: 'Bitcoin',
      platform: 'Binance',
      currency: 'USD',
      coinId: 'bitcoin',
      symbol: 'btc',
      quantity: '0.005',
      avgPrice: 65000,
    }),
    h({
      kind: 'crypto',
      name: 'Ethereum',
      platform: 'Binance',
      currency: 'USD',
      coinId: 'ethereum',
      symbol: 'eth',
      quantity: '0.1',
      avgPrice: 3000,
    }),
  ]

  // regular payments, a credit, an installment and two personal debts
  const day = (offset: number, months = 0) =>
    addMonths(addDays(today, offset), months).getTime() + 10 * 3_600_000
  const subsCat = byKey('subscriptions')
  const recurring: Recurring[] = [
    {
      name: 'Netflix',
      amount: 29_900,
      freq: 'month',
      startDate: day(3),
      auto: false,
      categoryId: subsCat,
      icon: 'repeat',
      color: '#6366F1',
    },
    {
      name: 'Spotify',
      amount: 9_900,
      freq: 'month',
      startDate: day(-20, 1),
      auto: true,
      categoryId: subsCat,
      icon: 'repeat',
      color: '#6366F1',
    },
    {
      name: 'Оренда',
      amount: 1_200_000,
      freq: 'month',
      startDate: day(12),
      auto: false,
      categoryId: byKey('rent'),
      icon: 'house',
      color: '#8B5CF6',
    },
    {
      name: 'Інтернет',
      amount: 25_000,
      freq: 'month',
      startDate: day(-1),
      auto: false,
      categoryId: byKey('utilities'),
      icon: 'zap',
      color: '#EAB308',
    },
  ].map(
    (r) =>
      ({
        id: newId(),
        type: 'expense',
        currency: 'UAH',
        accountId: card.id,
        tagIds: [],
        every: 1,
        done: 0,
        active: true,
        ...r,
      }) as unknown as Recurring,
  )
  const loansCat = byKey('loans')
  const loans: Loan[] = [
    {
      id: newId(),
      kind: 'installment',
      name: 'iPhone 16',
      lender: 'monobank',
      principal: 4_200_000,
      currency: 'UAH',
      rate: 0,
      monthlyFeePct: 1.9,
      oneTimeFee: 0,
      method: 'equal',
      count: 6,
      startDate: day(-65),
      firstPayment: day(5, -2),
      accountId: card.id,
      categoryId: loansCat,
      note: '',
      icon: 'landmark',
      color: '#64748B',
      paid: [1, 2].map((n) => ({ n, date: day(5, n - 3), amount: 779_800 })),
    } as Loan,
    {
      id: newId(),
      kind: 'credit',
      name: 'Кредит на ремонт',
      lender: 'ПриватБанк',
      principal: 10_000_000,
      currency: 'UAH',
      rate: 24,
      monthlyFeePct: 0,
      oneTimeFee: 50_000,
      method: 'annuity',
      count: 12,
      startDate: day(-40),
      firstPayment: day(20, -1),
      accountId: card.id,
      categoryId: loansCat,
      note: '',
      icon: 'landmark',
      color: '#64748B',
      paid: [{ n: 1, date: day(20, -1), amount: 945_596 }],
    } as Loan,
  ]
  const debts: Debt[] = [
    {
      id: newId(),
      direction: 'owed_to_me',
      person: 'Олег',
      amount: 150_000,
      currency: 'UAH',
      date: day(-10),
      dueDate: day(2),
      note: 'до зарплати',
      payments: [],
    } as unknown as Debt,
    {
      id: newId(),
      direction: 'i_owe',
      person: 'Брат',
      amount: 20_000,
      currency: 'USD',
      date: day(-30),
      dueDate: null,
      note: '',
      payments: [{ id: newId(), date: day(-5), amount: 5_000 }],
    } as unknown as Debt,
  ]

  // cashback on cafés, a shared dinner, goals
  const cafe = byKey('cafe')
  for (const t of txs) if (t.categoryId === cafe) t.cashback = Math.round(t.amount * 0.03)
  const sharedId = newId()
  txs.push({
    id: newId(),
    type: 'expense',
    accountId: card.id,
    amount: 180_000,
    currency: 'UAH',
    categoryId: cafe,
    tagIds: [],
    note: 'Вечеря',
    date: day(-2),
    source: 'manual',
    splitShare: 90_000,
    splitId: sharedId,
  } as unknown as Transaction)
  debts.push({
    id: sharedId,
    direction: 'owed_to_me',
    person: 'Олена',
    amount: 90_000,
    currency: 'UAH',
    date: day(-2),
    note: 'Кафе · Вечеря',
    payments: [],
    fromSplit: true,
  } as unknown as Debt)
  const goals: Goal[] = [
    {
      id: newId(),
      kind: 'emergency',
      name: 'Подушка безпеки',
      target: 0,
      currency: 'UAH',
      months: 3,
      accountIds: [jar.id],
      holdingIds: [],
      manual: 0,
      icon: 'shield',
      color: '#22C55E',
      order: 1,
    } as unknown as Goal,
    {
      id: newId(),
      kind: 'goal',
      name: 'Відпустка в Карпатах',
      target: 2_500_000,
      currency: 'UAH',
      deadline: day(0, 6),
      accountIds: [],
      holdingIds: [],
      manual: 600_000,
      icon: 'plane',
      color: '#06B6D4',
      order: 2,
    } as unknown as Goal,
  ]

  const wishes: Wish[] = [
    {
      id: newId(),
      name: 'Навушники Razer BlackShark V2 X',
      price: 220_000,
      currency: 'UAH',
      priority: 2,
      coolingUntil: Date.now() + 20 * 3_600_000,
      status: 'wish',
      link: 'https://rozetka.com.ua',
    } as Wish,
    {
      id: newId(),
      name: 'Книга «Психологія грошей»',
      price: 45_000,
      currency: 'UAH',
      priority: 1,
      coolingUntil: null,
      status: 'wish',
    } as Wish,
    {
      id: newId(),
      name: 'Друга клавіатура',
      price: 350_000,
      currency: 'UAH',
      priority: 3,
      coolingUntil: null,
      status: 'dropped',
      doneAt: day(-6),
    } as Wish,
  ]

  const now0 = Date.now()
  await db.transaction(
    'rw',
    [
      db.accounts,
      db.transactions,
      db.tags,
      db.holdings,
      db.recurring,
      db.loans,
      db.debts,
      db.goals,
      db.wishlist,
    ],
    async () => {
      await db.accounts.bulkAdd([card, cash, usd, jar])
      await db.tags.bulkAdd([tagTrip, tagHome])
      await db.transactions.bulkAdd(txs.filter((t) => t.date <= now0))
      await db.holdings.bulkAdd(holdings)
      await db.recurring.bulkAdd(recurring)
      await db.loans.bulkAdd(loans)
      await db.debts.bulkAdd(debts)
      await db.goals.bulkAdd(goals)
      await db.wishlist.bulkAdd(wishes)
    },
  )
}
