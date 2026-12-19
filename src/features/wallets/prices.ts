import { getJson } from './net'

export interface Quote {
  price: number
  change24h?: number
}

/** prices of coins by CoinGecko id (one request; a failure gives an empty map) */
export async function coinPrices(ids: string[]): Promise<Record<string, Quote>> {
  const list = [...new Set(ids)].filter(Boolean)
  if (!list.length) return {}
  try {
    const json = await getJson<Record<string, { usd?: number; usd_24h_change?: number }>>(
      `https://api.coingecko.com/api/v3/simple/price?ids=${encodeURIComponent(list.join(','))}&vs_currencies=usd&include_24hr_change=true`,
    )
    const out: Record<string, Quote> = {}
    for (const [id, v] of Object.entries(json ?? {}))
      if (v.usd) out[id] = { price: v.usd, change24h: v.usd_24h_change }
    return out
  } catch {
    return {}
  }
}
