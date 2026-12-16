import { readSecret } from '../security/secrets'
import { bingxPublic } from '../bingx/api'

/**
 * Prices of shares / ETFs, keyed like the holdings' coinId: "stk:<source>:<symbol>".
 * finnhub — US tickers (free key); bingx — tokenized stocks on BingX (through the proxy);
 * manual — no fetching, the holding keeps its own price.
 */
export interface Quote {
  price: number
  /** % change over the day */
  change?: number
}

export async function finnhubQuote(symbol: string, key: string): Promise<Quote | null> {
  const res = await fetch(
    `https://finnhub.io/api/v1/quote?symbol=${encodeURIComponent(symbol)}&token=${encodeURIComponent(key)}`,
    { cache: 'no-store' },
  )
  if (!res.ok) throw new Error(`Finnhub HTTP ${res.status}`)
  const j = (await res.json()) as { c?: number; dp?: number }
  return j.c && j.c > 0 ? { price: j.c, change: j.dp ?? undefined } : null
}

export async function bingxQuote(symbol: string): Promise<Quote | null> {
  const data = await bingxPublic<{ lastPrice: string | number; priceChangePercent?: string }[]>(
    '/openApi/spot/v1/ticker/24hr',
    { symbol, timestamp: Date.now() },
  )
  const t = data?.[0]
  const price = Number(t?.lastPrice)
  if (!(price > 0)) return null
  const ch = parseFloat(String(t?.priceChangePercent ?? '').replace('%', ''))
  return { price, change: Number.isFinite(ch) ? ch : undefined }
}

/** fetch every "stk:" id that has a live source; unknown ones are skipped */
export async function fetchStockQuotes(ids: string[]): Promise<Record<string, Quote>> {
  const out: Record<string, Quote> = {}
  const finnhubKey = ids.some((id) => id.startsWith('stk:finnhub:'))
    ? await readSecret('finnhub.key')
    : null
  await Promise.all(
    ids.map(async (id) => {
      const [, source, ...rest] = id.split(':')
      const symbol = rest.join(':')
      try {
        const q =
          source === 'finnhub' && finnhubKey
            ? await finnhubQuote(symbol, finnhubKey)
            : source === 'bingx'
              ? await bingxQuote(symbol)
              : null
        if (q) out[id] = q
      } catch {
        /* this one stays on its last price */
      }
    }),
  )
  return out
}

export interface StockHit {
  symbol: string
  name: string
}

export async function searchFinnhub(query: string): Promise<StockHit[]> {
  const key = await readSecret('finnhub.key')
  if (!key) throw new Error('no finnhub key')
  const res = await fetch(
    `https://finnhub.io/api/v1/search?q=${encodeURIComponent(query)}&token=${encodeURIComponent(key)}`,
  )
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  const j = (await res.json()) as {
    result?: { symbol: string; description: string; type: string }[]
  }
  return (j.result ?? [])
    .filter((r) => !r.symbol.includes('.') || r.symbol.endsWith('.US'))
    .slice(0, 8)
    .map((r) => ({ symbol: r.symbol, name: r.description }))
}

let bingxSymbols: { at: number; list: string[] } | null = null

/** BingX spot pairs that match the text (e.g. "AAPL" → "AAPLX-USDT") */
export async function searchBingx(query: string): Promise<StockHit[]> {
  if (!bingxSymbols || Date.now() - bingxSymbols.at > 3_600_000) {
    const data = await bingxPublic<{ symbols?: { symbol: string; status: number }[] }>(
      '/openApi/spot/v1/common/symbols',
      { timestamp: Date.now() },
    )
    bingxSymbols = {
      at: Date.now(),
      list: (data.symbols ?? []).filter((s) => s.status === 1).map((s) => s.symbol),
    }
  }
  const q = query.trim().toUpperCase()
  return bingxSymbols.list
    .filter((s) => s.endsWith('-USDT') && s.includes(q))
    .sort((a, b) => a.indexOf(q) - b.indexOf(q) || a.length - b.length)
    .slice(0, 8)
    .map((s) => ({ symbol: s, name: s.replace('-USDT', '') }))
}
