import { describe, expect, it } from 'vitest'
import {
  bondCouponDates,
  computeBond,
  computeCrypto,
  computeDeposit,
  computeEarn,
  bondTotals,
  computeHolding,
  formatQty,
  summarizeLots,
  upcomingPayouts,
  xirr,
} from './calc'
import type { BondHolding, CryptoHolding, DepositHolding, EarnHolding } from './types'

const d = (y: number, m: number, day: number, h = 0) => new Date(y, m - 1, day, h).getTime()
const base = { platform: '', note: '', order: 0, archived: false, createdAt: 0, updatedAt: 0 }

const deposit = (p: Partial<DepositHolding> = {}): DepositHolding => ({
  ...base,
  id: 'dep',
  kind: 'deposit',
  name: 'Mono',
  currency: 'UAH',
  principal: 1_000_000, // 10 000 ₴
  rate: 16,
  startDate: d(2027, 1, 1),
  termMonths: 12,
  capitalization: false,
  payout: 'monthly',
  taxRate: 0.23,
  ...p,
})

describe('deposit', () => {
  it('monthly payout without capitalisation: 12 payouts, 23% tax, 365-day year', () => {
    const s = computeDeposit(deposit(), d(2027, 1, 16))
    const interest = s.events.filter((e) => e.kind === 'interest')
    expect(interest).toHaveLength(12)
    expect(interest[0].date).toBe(d(2027, 2, 1))
    expect(interest[0].gross).toBeCloseTo((1_000_000 * 0.16 * 31) / 365, 6)
    const totalNet = interest.reduce((a, e) => a + e.amount, 0)
    expect(totalNet).toBeCloseTo(1_000_000 * 0.16 * 0.77, 4) // 1 232 ₴ for the year
    expect(s.endTotal).toBeCloseTo(1_000_000 + 1_000_000 * 0.16 * 0.77, 4)
    // 15 days into January
    expect(s.accrued).toBeCloseTo((1_000_000 * 0.16 * 15 * 0.77) / 365, 4)
    expect(s.value).toBeCloseTo(1_000_000 + s.accrued, 6)
    expect(s.next?.date).toBe(d(2027, 2, 1))
    expect(s.perSecond).toBeCloseTo((1_000_000 * 0.16 * 0.77) / 365 / 86400, 10)
  })

  it('counts paid interest and moves the next payout forward', () => {
    const s = computeDeposit(deposit(), d(2027, 3, 10))
    expect(s.paid).toBeCloseTo((1_000_000 * 0.16 * 0.77 * (31 + 28)) / 365, 4)
    expect(s.next?.date).toBe(d(2027, 4, 1))
  })

  it('capitalisation grows the amount and beats simple interest', () => {
    const simple = computeDeposit(deposit(), d(2028, 2, 1))
    const cap = computeDeposit(deposit({ capitalization: true }), d(2028, 2, 1))
    expect(cap.matured).toBe(true)
    expect(cap.value).toBeGreaterThan(1_000_000 + 1_000_000 * 0.16 * 0.77)
    expect(cap.endTotal).toBeGreaterThan(simple.endTotal!)
    expect(cap.events.filter((e) => e.kind === 'capitalization')).toHaveLength(12)
  })

  it('interest at the end: one payout on maturity', () => {
    const s = computeDeposit(deposit({ payout: 'end' }), d(2027, 6, 1))
    expect(s.events.map((e) => e.kind)).toEqual(['interest', 'principal'])
    expect(s.next?.date).toBe(d(2028, 1, 1))
  })

  it('not started yet: no accrual', () => {
    const s = computeDeposit(deposit(), d(2026, 12, 1))
    expect(s.accrued).toBe(0)
    expect(s.value).toBe(1_000_000)
  })
})

const bond = (p: Partial<BondHolding> = {}): BondHolding => ({
  ...base,
  id: 'b',
  kind: 'bond',
  name: 'ОВДП',
  currency: 'UAH',
  isin: 'UA4000000000',
  quantity: 10,
  nominal: 100_000, // 1000 ₴
  price: 98_000, // bought at 980 ₴
  purchaseDate: d(2027, 1, 15),
  couponRate: 16,
  couponsPerYear: 2,
  maturityDate: d(2028, 6, 1),
  couponDates: [],
  taxRate: 0,
  ...p,
})

describe('bond', () => {
  it('generates semi-annual coupon dates back from maturity', () => {
    expect(bondCouponDates(bond())).toEqual([
      d(2026, 12, 1),
      d(2027, 6, 1),
      d(2027, 12, 1),
      d(2028, 6, 1),
    ])
  })

  it('coupons, accrued coupon, redemption', () => {
    const s = computeBond(bond(), d(2027, 3, 1))
    const coupons = s.events.filter((e) => e.kind === 'coupon')
    expect(coupons.map((e) => e.date)).toEqual([d(2027, 6, 1), d(2027, 12, 1), d(2028, 6, 1)])
    expect(coupons[0].amount).toBe(80_000) // 10 × 80 ₴
    expect(s.next?.date).toBe(d(2027, 6, 1))
    // accrues from the purchase day so that by the coupon date it equals the full coupon received
    const share = (d(2027, 3, 1) - d(2027, 1, 15)) / (d(2027, 6, 1) - d(2027, 1, 15))
    expect(s.accrued).toBeCloseTo(80_000 * share, 6)
    expect(s.invested).toBe(980_000)
    expect(s.endTotal).toBe(3 * 80_000 + 1_000_000)
    // bought below nominal → yield above the coupon rate
    expect(s.ytm!).toBeGreaterThan(0.16)
    expect(s.ytm!).toBeLessThan(0.22)
  })

  it('explicit coupon dates override generation', () => {
    const s = computeBond(bond({ couponDates: [d(2027, 9, 1), d(2028, 6, 1)] }), d(2027, 3, 1))
    expect(s.events.filter((e) => e.kind === 'coupon').map((e) => e.date)).toEqual([
      d(2027, 9, 1),
      d(2028, 6, 1),
    ])
  })

  it('after maturity nothing is held', () => {
    const s = computeBond(bond(), d(2028, 7, 1))
    expect(s.matured).toBe(true)
    expect(s.value).toBe(0)
    expect(s.paid).toBe(240_000)
  })
})

const earn = (p: Partial<EarnHolding> = {}): EarnHolding => ({
  ...base,
  id: 'e',
  kind: 'earn',
  name: 'USDT earn',
  currency: 'USDT',
  amount: 100_000, // 1000 USDT
  apr: 4,
  startDate: d(2027, 1, 1),
  endDate: null,
  accrual: 'daily',
  compounding: true,
  taxRate: 0,
  ...p,
})

describe('earn', () => {
  it('daily compounding for a year ≈ (1 + 4%/365)^365', () => {
    const s = computeEarn(earn(), d(2028, 1, 1))
    expect(s.value).toBeCloseTo(100_000 * (1 + 0.04 / 365) ** 365, 0)
    expect(s.next?.date).toBe(d(2028, 1, 2))
  })
  it('simple (no compounding) pays out, value stays', () => {
    const s = computeEarn(earn({ compounding: false }), d(2027, 1, 31, 12))
    expect(s.paid).toBeCloseTo((100_000 * 0.04 * 30) / 365, 6)
    expect(s.value).toBeCloseTo(100_000 + s.accrued, 6)
  })
  it('fixed term ends with the principal', () => {
    const s = computeEarn(earn({ endDate: d(2027, 4, 1), accrual: 'monthly' }), d(2027, 1, 10))
    expect(s.events.at(-1)?.kind).toBe('principal')
    expect(s.events.filter((e) => e.kind === 'capitalization')).toHaveLength(3)
  })
})

describe('crypto', () => {
  const btc: CryptoHolding = {
    ...base,
    id: 'c',
    kind: 'crypto',
    name: 'Bitcoin',
    currency: 'USD',
    coinId: 'bitcoin',
    symbol: 'BTC',
    quantity: '0.05',
    avgPrice: 60000,
  }
  it('value and P&L from live price', () => {
    const s = computeCrypto(btc, { bitcoin: 90000 })
    expect(s.value).toBeCloseTo(450_000) // $4 500 in cents
    expect(s.pnl).toBeCloseTo(150_000)
    expect(s.pnlPct).toBeCloseTo(0.5)
  })
  it('falls back to invested value when no price', () => {
    const s = computeCrypto(btc, {})
    expect(s.priceMissing).toBe(true)
    expect(s.value).toBeCloseTo(300_000)
  })
})

describe('xirr / upcoming', () => {
  it('10% for one year', () => {
    expect(
      xirr([
        { amount: -1000, date: d(2027, 1, 1) },
        { amount: 1100, date: d(2028, 1, 1) },
      ]),
    ).toBeCloseTo(0.1, 6)
  })
  it('merges next payouts across holdings', () => {
    const now = d(2027, 3, 1)
    const list = [deposit(), bond()].map((h) => ({
      holding: h,
      state: h.kind === 'deposit' ? computeDeposit(h, now) : computeBond(h, now),
    }))
    const up = upcomingPayouts(list, now, 4)
    expect(up.map((e) => e.date)).toEqual([
      d(2027, 4, 1),
      d(2027, 5, 1),
      d(2027, 6, 1),
      d(2027, 6, 1),
    ])
  })
})

describe('crypto purchases', () => {
  it('averages several purchases', () => {
    const s = summarizeLots([
      { qty: '0.01', cost: 600 },
      { qty: '0.01', cost: 800 },
    ])
    expect(s.qty).toBe(0.02)
    expect(s.cost).toBe(1400)
    expect(s.avg).toBeCloseTo(70000)
  })
  it('ignores empty rows and float noise', () => {
    expect(
      summarizeLots([
        { qty: '', cost: 5 },
        { qty: '0.1', cost: 10 },
        { qty: '0.2', cost: 20 },
      ]).qty,
    ).toBe(0.3)
    expect(formatQty(0.1 + 0.2)).toBe('0.3')
  })
})

describe('top-ups and stacked purchases', () => {
  it('deposit top-up earns interest from its date', () => {
    const base = computeDeposit(deposit(), d(2027, 1, 31))
    const topped = computeDeposit(
      deposit({ topUps: [{ date: d(2027, 1, 16), amount: 500_000 }] }),
      d(2027, 1, 31),
    )
    expect(topped.invested).toBe(1_500_000)
    // extra interest = 5 000 ₴ × 16% × 15 days / 365, after 23% tax
    expect(topped.accrued - base.accrued).toBeCloseTo((500_000 * 0.16 * 15 * 0.77) / 365, 4)
    expect(topped.value).toBeCloseTo(1_500_000 + topped.accrued, 4)
    expect(topped.perSecond).toBeCloseTo(base.perSecond * 1.5, 10)
    const jan = topped.events[0]
    expect(jan.gross).toBeCloseTo((1_000_000 * 0.16 * 31 + 500_000 * 0.16 * 16) / 365, 4)
    expect(topped.events.at(-1)?.amount).toBe(1_500_000) // principal returned incl. top-up
  })

  it('earn top-up joins compounding', () => {
    const s = computeEarn(
      earn({ topUps: [{ date: d(2027, 7, 2), amount: 100_000 }] }),
      d(2028, 1, 1),
    )
    expect(s.invested).toBe(200_000)
    expect(s.value).toBeGreaterThan(200_000 + 4000)
  })

  it('bond bought twice: coupons only on bonds held before each coupon date', () => {
    const b2 = bond({
      lots: [
        { qty: 10, price: 98_000, date: d(2027, 1, 15) },
        { qty: 5, price: 99_000, date: d(2027, 7, 1) },
      ],
    })
    const s = computeBond(b2, d(2027, 8, 1))
    const coupons = s.events.filter((e) => e.kind === 'coupon')
    expect(coupons.map((e) => e.amount)).toEqual([80_000, 120_000, 120_000]) // 10 then 15 bonds × 80 ₴
    expect(s.events.at(-1)).toMatchObject({ kind: 'redemption', amount: 1_500_000 })
    expect(s.invested).toBe(10 * 98_000 + 5 * 99_000)
    expect(s.qty).toBe(15)
    expect(bondTotals(b2.lots!)).toEqual({
      quantity: 15,
      price: 98_333,
      purchaseDate: d(2027, 1, 15),
    })
    expect(computeHolding(b2, d(2027, 8, 1)).ytm).toBeGreaterThan(0.16)
  })
})
