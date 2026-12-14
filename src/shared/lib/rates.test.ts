import { describe, expect, it } from 'vitest'
import { convert, impliedRate, parseMono, parseNbu } from './rates'

describe('parseNbu', () => {
  it('reads NBU list and adds UAH and USDT', () => {
    const r = parseNbu([
      { cc: 'USD', rate: 41.5 },
      { cc: 'EUR', rate: 43.25 },
      { cc: 'XXX', rate: 0 },
    ])
    expect(r).toEqual({ USD: 41.5, EUR: 43.25, UAH: 1, USDT: 41.5, USDC: 41.5 })
  })
})

describe('parseMono', () => {
  it('uses mid of buy/sell and falls back to cross rate', () => {
    const { rates, buySell } = parseMono([
      { currencyCodeA: 840, currencyCodeB: 980, rateBuy: 41.2, rateSell: 41.8 },
      { currencyCodeA: 978, currencyCodeB: 980, rateBuy: 43, rateSell: 44 },
      { currencyCodeA: 985, currencyCodeB: 980, rateCross: 10.5 },
      { currencyCodeA: 978, currencyCodeB: 840, rateBuy: 1.04, rateSell: 1.05 },
    ])
    expect(rates.USD).toBeCloseTo(41.5)
    expect(rates.EUR).toBeCloseTo(43.5)
    expect(rates.PLN).toBe(10.5)
    expect(rates.USDT).toBeCloseTo(41.5)
    expect(buySell?.USD).toEqual({ buy: 41.2, sell: 41.8 })
  })
})

describe('convert', () => {
  const rates = { UAH: 1, USD: 40, EUR: 44 }
  it('converts through UAH with rounding to minor units', () => {
    expect(convert(10000, 'USD', 'UAH', rates)).toBe(400000) // $100 → 4000 ₴
    expect(convert(400000, 'UAH', 'USD', rates)).toBe(10000)
    expect(convert(10000, 'EUR', 'USD', rates)).toBe(11000) // €100 → $110
    expect(convert(100, 'UAH', 'USD', rates)).toBe(3) // 1 ₴ → $0.025 → 3 cents
  })
  it('returns null when a rate is unknown', () => {
    expect(convert(100, 'PLN', 'UAH', rates)).toBeNull()
    expect(convert(100, 'USD', 'UAH', undefined)).toBeNull()
  })
  it('same currency is unchanged', () => {
    expect(convert(123, 'PLN', 'PLN', undefined)).toBe(123)
  })
})

describe('impliedRate', () => {
  it('computes exchange rate from gave/received', () => {
    expect(impliedRate(5000, 'USD', 207500, 'UAH')).toBeCloseTo(41.5) // $50 → 2075 ₴
  })
})
