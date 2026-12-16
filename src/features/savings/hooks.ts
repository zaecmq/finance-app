import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useMemo, useState } from 'react'
import { create } from 'zustand'
import { db } from '../../shared/db/db'
import { decimalsOf } from '../../shared/lib/money'
import { rateOf, type RatesToUAH } from '../../shared/lib/rates'
import { computeHolding, type HoldingState } from './calc'
import type { Holding } from './types'
import { fetchStockQuotes, type Quote } from './stockPrices'

const EMPTY: Holding[] = []

export function useHoldings(): Holding[] {
  return (
    useLiveQuery(async () =>
      (await db.holdings.orderBy('order').toArray()).filter((h) => !h.deletedAt),
    ) ?? EMPTY
  )
}

/** Re-renders every `ms` milliseconds — drives the ticking counters. */
export function useNow(ms = 1000): number {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), ms)
    return () => clearInterval(id)
  }, [ms])
  return now
}

/** Float conversion (no rounding) so live counters stay smooth. */
export function valueIn(
  minor: number,
  from: string,
  to: string,
  rates: RatesToUAH | undefined,
): number | null {
  if (from === to) return minor
  const a = rateOf(from, rates)
  const b = rateOf(to, rates)
  if (!a || !b) return null
  return ((minor / 10 ** decimalsOf(from)) * a * 10 ** decimalsOf(to)) / b
}

// ---------------- crypto prices (CoinGecko, no key) ----------------

const PRICE_KEY = 'crypto:prices'
const PRICE_MAX_AGE = 60_000
const PRICE_URL = 'https://api.coingecko.com/api/v3/simple/price'

interface PriceCache {
  prices: Record<string, number>
  /** % change over the last 24 h */
  changes?: Record<string, number>
}

const usePriceStatus = create<{ loading: boolean; error: string | null; last: number }>(() => ({
  loading: false,
  error: null,
  last: 0,
}))

export async function refreshPrices(ids: string[]): Promise<void> {
  const st = usePriceStatus.getState()
  if (!ids.length || st.loading || Date.now() - st.last < 15_000) return
  usePriceStatus.setState({ loading: true, error: null, last: Date.now() })
  try {
    // coins → CoinGecko; shares ("stk:…") → their own source
    const coins = ids.filter((id) => !id.startsWith('stk:'))
    const stocks = ids.filter((id) => id.startsWith('stk:') && !id.startsWith('stk:manual:'))
    const [json, quotes] = await Promise.all([
      coins.length
        ? fetch(
            `${PRICE_URL}?ids=${encodeURIComponent(coins.join(','))}&vs_currencies=usd&include_24hr_change=true`,
            { cache: 'no-store' },
          ).then(async (res) => {
            if (!res.ok) throw new Error(`HTTP ${res.status}`)
            return (await res.json()) as Record<string, { usd?: number; usd_24h_change?: number }>
          })
        : Promise.resolve({} as Record<string, { usd?: number; usd_24h_change?: number }>),
      stocks.length ? fetchStockQuotes(stocks) : Promise.resolve({} as Record<string, Quote>),
    ])
    const old = (await db.ratesCache.get(PRICE_KEY))?.data as PriceCache | undefined
    const prices: Record<string, number> = { ...(old?.prices ?? {}) }
    const changes: Record<string, number> = { ...(old?.changes ?? {}) }
    for (const [id, v] of Object.entries(json)) {
      if (typeof v?.usd === 'number') prices[id] = v.usd
      if (typeof v?.usd_24h_change === 'number') changes[id] = v.usd_24h_change
    }
    for (const [id, q] of Object.entries(quotes)) {
      prices[id] = q.price
      if (q.change !== undefined) changes[id] = q.change
    }
    await db.ratesCache.put({ key: PRICE_KEY, data: { prices, changes }, fetchedAt: Date.now() })
    usePriceStatus.setState({ loading: false })
  } catch (e) {
    usePriceStatus.setState({ loading: false, error: e instanceof Error ? e.message : String(e) })
  }
}

/** Live USD prices for the given CoinGecko ids, refreshed every minute while visible. */
export function useCryptoPrices(ids: string[]) {
  const row = useLiveQuery(() => db.ratesCache.get(PRICE_KEY))
  const status = usePriceStatus()
  const key = [...new Set(ids)].sort().join(',')

  useEffect(() => {
    if (!key) return
    const list = key.split(',')
    const tick = () => {
      if (document.visibilityState !== 'visible' || !navigator.onLine) return
      void db.ratesCache.get(PRICE_KEY).then((r) => {
        const have = (r?.data as PriceCache | undefined)?.prices ?? {}
        const stale = !r || Date.now() - r.fetchedAt > PRICE_MAX_AGE
        const live = list.filter((id) => !id.startsWith('stk:manual:'))
        if (live.length && (stale || live.some((id) => have[id] === undefined)))
          void refreshPrices(live)
      })
    }
    tick()
    const id = setInterval(tick, 30_000)
    document.addEventListener('visibilitychange', tick)
    return () => {
      clearInterval(id)
      document.removeEventListener('visibilitychange', tick)
    }
  }, [key])

  return {
    prices: (row?.data as PriceCache | undefined)?.prices,
    changes: (row?.data as PriceCache | undefined)?.changes,
    fetchedAt: row?.fetchedAt,
    loading: status.loading,
    error: status.error,
  }
}

export interface CoinHit {
  id: string
  name: string
  symbol: string
  thumb: string
}

export async function searchCoins(query: string): Promise<CoinHit[]> {
  const res = await fetch(
    `https://api.coingecko.com/api/v3/search?query=${encodeURIComponent(query)}`,
  )
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  const json = (await res.json()) as { coins?: CoinHit[] }
  return (json.coins ?? []).slice(0, 8)
}

// ---------------- states ----------------

export interface HoldingWithState {
  holding: Holding
  state: HoldingState
}

export function useHoldingStates(now: number): {
  items: HoldingWithState[]
  pricesError: string | null
  pricesAt?: number
} {
  const holdings = useHoldings()
  const ids = holdings
    .filter((h) => h.kind === 'crypto')
    .map((h) => (h.kind === 'crypto' ? h.coinId : ''))
  const { prices, changes, error, fetchedAt } = useCryptoPrices(ids)
  // a change made a moment ago (top-up, purchase) counts immediately, not at the next tick
  const latest = holdings.reduce((m, x) => Math.max(m, x.updatedAt ?? 0), 0)
  const at = Math.max(now, latest)
  const items = useMemo(
    () =>
      holdings.map((holding) => ({
        holding,
        state: computeHolding(holding, at, prices, changes),
      })),
    [holdings, at, prices, changes],
  )
  return { items, pricesError: error, pricesAt: fetchedAt }
}

export interface SavingsTotals {
  value: number
  accrued: number
  perSecond: number
  earned: number
  missing: string[]
}

/** Totals in one currency (floats). Archived holdings are not counted. */
export function savingsTotals(
  items: HoldingWithState[],
  currency: string,
  rates: RatesToUAH | undefined,
): SavingsTotals {
  const t: SavingsTotals = { value: 0, accrued: 0, perSecond: 0, earned: 0, missing: [] }
  for (const { holding, state } of items) {
    if (holding.archived) continue
    const k = (v: number) => valueIn(v, holding.currency, currency, rates)
    const v = k(state.value)
    if (v === null) {
      t.missing.push(holding.currency)
      continue
    }
    t.value += v
    t.accrued += k(state.accrued) ?? 0
    t.perSecond += k(state.perSecond) ?? 0
    t.earned += k(state.earned) ?? 0
  }
  t.missing = [...new Set(t.missing)]
  return t
}
