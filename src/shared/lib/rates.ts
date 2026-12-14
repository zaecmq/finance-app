import { decimalsOf } from './money'

/** How many UAH one unit of a currency costs. UAH itself is always 1. */
export type RatesToUAH = Record<string, number>

export type RateSource = 'nbu' | 'mono'

export interface RatesSnapshot {
  source: RateSource
  rates: RatesToUAH
  /** Monobank only: bank buys / sells */
  buySell?: Record<string, { buy: number; sell: number }>
  fetchedAt: number
}

export const NBU_URL = 'https://bank.gov.ua/NBUStatService/v1/statdirectory/exchangenew?json'
export const MONO_URL = 'https://api.monobank.ua/bank/currency'

/** USDT and USDC are pegged to the dollar; we value them as 1 USD. */
function withDerived(rates: RatesToUAH): RatesToUAH {
  const out: RatesToUAH = { ...rates, UAH: 1 }
  if (out.USD && !out.USDT) out.USDT = out.USD
  if (out.USD && !out.USDC) out.USDC = out.USD
  return out
}

interface NbuRow {
  cc: string
  rate: number
}

export function parseNbu(rows: NbuRow[]): RatesToUAH {
  const rates: RatesToUAH = {}
  for (const r of rows) {
    if (typeof r?.cc === 'string' && typeof r.rate === 'number' && r.rate > 0) rates[r.cc] = r.rate
  }
  return withDerived(rates)
}

const ISO_NUMERIC: Record<number, string> = {
  840: 'USD',
  978: 'EUR',
  985: 'PLN',
  826: 'GBP',
  756: 'CHF',
  203: 'CZK',
}

interface MonoRow {
  currencyCodeA: number
  currencyCodeB: number
  rateBuy?: number
  rateSell?: number
  rateCross?: number
}

export function parseMono(rows: MonoRow[]): Pick<RatesSnapshot, 'rates' | 'buySell'> {
  const rates: RatesToUAH = {}
  const buySell: Record<string, { buy: number; sell: number }> = {}
  for (const r of rows) {
    if (r?.currencyCodeB !== 980) continue
    const code = ISO_NUMERIC[r.currencyCodeA]
    if (!code) continue
    if (r.rateBuy && r.rateSell) {
      rates[code] = (r.rateBuy + r.rateSell) / 2
      buySell[code] = { buy: r.rateBuy, sell: r.rateSell }
    } else if (r.rateCross) {
      rates[code] = r.rateCross
    }
  }
  return { rates: withDerived(rates), buySell }
}

export async function fetchRates(source: RateSource): Promise<RatesSnapshot> {
  const res = await fetch(source === 'nbu' ? NBU_URL : MONO_URL, { cache: 'no-store' })
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  const json = await res.json()
  if (!Array.isArray(json)) throw new Error('Unexpected response')
  const parsed = source === 'nbu' ? { rates: parseNbu(json) } : parseMono(json)
  if (Object.keys(parsed.rates).length < 3) throw new Error('No rates in response')
  return { source, ...parsed, fetchedAt: Date.now() }
}

/** UAH per unit, or undefined when we don't know the currency. */
export function rateOf(currency: string, rates: RatesToUAH | undefined): number | undefined {
  if (currency === 'UAH') return 1
  return rates?.[currency]
}

/**
 * Convert minor units between currencies through UAH.
 * Returns null when a rate is missing.
 */
export function convert(
  minor: number,
  from: string,
  to: string,
  rates: RatesToUAH | undefined,
): number | null {
  if (from === to) return minor
  const rFrom = rateOf(from, rates)
  const rTo = rateOf(to, rates)
  if (!rFrom || !rTo) return null
  const major = minor / 10 ** decimalsOf(from)
  const target = (major * rFrom) / rTo
  return Math.round(target * 10 ** decimalsOf(to))
}

/** Exchange rate implied by "gave X, received Y" (units of `to` per 1 `from`). */
export function impliedRate(amount: number, from: string, toAmount: number, to: string): number {
  const a = amount / 10 ** decimalsOf(from)
  const b = toAmount / 10 ** decimalsOf(to)
  return a === 0 ? 0 : b / a
}
