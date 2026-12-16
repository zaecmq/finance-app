import { db } from '../../shared/db/db'
import { create } from 'zustand'
import type { ExchangeHolding, HoldingDraft } from '../savings/types'
import { BingxError, bingxConfig, bingxPublic, bingxSigned } from './api'

const STABLE = new Set(['USDT', 'USDC', 'FDUSD', 'BUSD', 'USD', 'DAI', 'TUSD'])

interface Bal {
  asset: string
  free: string
  locked: string
}
interface Ticker {
  symbol: string
  lastPrice: number | string
}
interface Position {
  symbol: string
  positionSide: string
  positionAmt: string
  avgPrice: string
  unrealizedProfit: string
  leverage: number
  liquidationPrice?: number
}

export const useBingxSync = create<{ running: boolean; lastError: string | null }>(() => ({
  running: false,
  lastError: null,
}))

/** the holding that mirrors the BingX account (there is at most one) */
export async function bingxHolding(): Promise<ExchangeHolding | undefined> {
  const all = await db.holdings.toArray()
  return all.find((h) => h.kind === 'exchange' && h.exchange === 'bingx' && !h.deletedAt) as
    ExchangeHolding | undefined
}

const num = (v: unknown) => {
  const n = Number(v)
  return Number.isFinite(n) ? n : 0
}

/**
 * Fetch balances from BingX and save them into the "BingX" holding (created on first sync).
 * Total = the exchange's own USDT valuation of every account; coins and positions are details.
 */
export async function syncBingx(): Promise<ExchangeHolding> {
  if (useBingxSync.getState().running) throw new BingxError('busy', 'api')
  useBingxSync.setState({ running: true, lastError: null })
  try {
    const cfg = await bingxConfig()
    if (!cfg.proxy || !cfg.key || !cfg.secret) throw new BingxError('not set up', 'setup')
    const overview = await bingxSigned<{ accountType: string; usdtBalance: string }[]>(
      '/openApi/account/v1/allAccountBalance',
      {},
      cfg,
    )
    // the rest is optional detail: one failing must not break the total
    const [spot, fund, positions] = await Promise.all([
      bingxSigned<{ balances?: Bal[] }>('/openApi/spot/v1/account/balance', {}, cfg).catch(
        () => null,
      ),
      bingxSigned<{ assets?: Bal[] }>('/openApi/fund/v1/account/balance', {}, cfg).catch(
        () => null,
      ),
      bingxSigned<Position[]>('/openApi/swap/v2/user/positions', {}, cfg).catch(() => null),
    ])

    const coins = [
      ...(spot?.balances ?? []).map((b) => ({ ...b, where: 'spot' as const })),
      ...(fund?.assets ?? []).map((b) => ({ ...b, where: 'fund' as const })),
    ]
      .map((b) => ({ asset: b.asset, qty: num(b.free) + num(b.locked), where: b.where }))
      .filter((b) => b.qty > 0)

    // prices of the coins in USDT (one request for all tickers)
    const prices = new Map<string, number>()
    if (coins.some((c) => !STABLE.has(c.asset))) {
      const tickers = await bingxPublic<Ticker[]>('/openApi/spot/v1/ticker/24hr').catch(() => [])
      for (const t of tickers) {
        const [base, quote] = t.symbol.split('-')
        if (quote === 'USDT' && num(t.lastPrice) > 0) prices.set(base, num(t.lastPrice))
      }
    }
    const assets = coins
      .map((c) => {
        const p = STABLE.has(c.asset) ? 1 : prices.get(c.asset)
        return { ...c, usd: p !== undefined ? c.qty * p : null }
      })
      .filter((c) => c.usd === null || c.usd >= 0.01)
      .sort((a, b) => (b.usd ?? 0) - (a.usd ?? 0))

    const parts = overview
      .map((p) => ({ type: p.accountType, usd: num(p.usdtBalance) }))
      .filter((p) => p.usd > 0)
    // the funding account is not always in the overview — add it from its coins
    if (!overview.some((p) => /fund/i.test(p.accountType))) {
      const fundUsd = assets.filter((a) => a.where === 'fund').reduce((s, a) => s + (a.usd ?? 0), 0)
      if (fundUsd > 0) parts.push({ type: 'fund', usd: fundUsd })
    }
    const total = parts.reduce((s, p) => s + p.usd, 0)

    const pos = (positions ?? [])
      .filter((p) => num(p.positionAmt) !== 0)
      .map((p) => ({
        symbol: p.symbol,
        side: p.positionSide,
        qty: Math.abs(num(p.positionAmt)),
        entry: num(p.avgPrice),
        pnl: num(p.unrealizedProfit),
        leverage: p.leverage,
        liq: p.liquidationPrice ? num(p.liquidationPrice) : null,
      }))

    const data = {
      value: Math.round(total * 100),
      parts,
      assets,
      positions: pos,
      syncedAt: Date.now(),
      error: null,
    }
    const existing = await bingxHolding()
    if (existing) {
      const next: ExchangeHolding = { ...existing, ...data }
      await db.holdings.put(next)
      return next
    }
    const draft: HoldingDraft = {
      kind: 'exchange',
      exchange: 'bingx',
      name: 'BingX',
      platform: 'BingX',
      currency: 'USD',
      note: '',
      order: Date.now(),
      archived: false,
      ...data,
    }
    const id = await db.holdings.add(draft as ExchangeHolding)
    return { ...(draft as ExchangeHolding), id: String(id) }
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e)
    useBingxSync.setState({ lastError: msg })
    const h = await bingxHolding().catch(() => undefined)
    if (h) await db.holdings.put({ ...h, error: msg } as ExchangeHolding)
    throw e
  } finally {
    useBingxSync.setState({ running: false })
  }
}

/** sync when the savings are opened, at most every few minutes */
export async function syncBingxIfStale(maxAgeMs = 5 * 60_000): Promise<void> {
  const h = await bingxHolding()
  if (!h || h.archived) return
  if (Date.now() - h.syncedAt < maxAgeMs || !navigator.onLine) return
  await syncBingx().catch(() => undefined)
}
