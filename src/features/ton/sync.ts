import { create } from 'zustand'
import { db } from '../../shared/db/db'
import type { ExchangeHolding, HoldingDraft } from '../savings/types'
import { parseDiff, TonError, tonGet } from './api'

interface Account {
  balance: number | string
  status?: string
}
interface JettonBalance {
  balance: string
  price?: { prices?: Record<string, number>; diff_24h?: Record<string, string> }
  wallet_address?: { is_scam?: boolean }
  jetton: { symbol: string; name: string; decimals: number; verification?: string }
}
interface Rates {
  rates: Record<string, { prices?: Record<string, number>; diff_24h?: Record<string, string> }>
}

type Asset = ExchangeHolding['assets'][number]

/** which wallets are being refreshed right now */
export const useTonSync = create<{ running: Record<string, boolean> }>(() => ({ running: {} }))

const setRunning = (id: string, on: boolean) =>
  useTonSync.setState((s) => ({ running: { ...s.running, [id]: on } }))

export async function tonHoldings(): Promise<ExchangeHolding[]> {
  const all = await db.holdings.toArray()
  return all.filter(
    (h) => h.kind === 'exchange' && h.exchange === 'ton' && !h.deletedAt,
  ) as ExchangeHolding[]
}

/**
 * Read a wallet: TON + every jetton with a price. Coins worth less than one cent, jettons
 * marked as scam and ones without a price are left out (wallets collect a lot of spam).
 */
export async function readWallet(address: string): Promise<{ value: number; assets: Asset[] }> {
  const acc = await tonGet<Account>(`/accounts/${encodeURIComponent(address)}`)
  const jet = await tonGet<{ balances?: JettonBalance[] }>(
    `/accounts/${encodeURIComponent(address)}/jettons?currencies=usd`,
  )
  const rate = await tonGet<Rates>('/rates?tokens=ton&currencies=usd')
  const ton = rate.rates.TON ?? rate.rates.ton
  const tonPrice = ton?.prices?.USD ?? 0
  const tonQty = Number(acc.balance) / 1e9

  const assets: Asset[] = []
  if (tonQty > 0)
    assets.push({
      asset: 'TON',
      qty: tonQty,
      usd: tonPrice ? tonQty * tonPrice : null,
      where: 'wallet',
      price: tonPrice || undefined,
      change24h: parseDiff(ton?.diff_24h?.USD),
    })
  for (const b of jet.balances ?? []) {
    if (b.wallet_address?.is_scam || b.jetton.verification === 'blacklist') continue
    const qty = Number(b.balance) / 10 ** (b.jetton.decimals ?? 9)
    const price = b.price?.prices?.USD ?? 0
    const usd = qty * price
    if (!(qty > 0) || !(usd >= 0.01)) continue
    assets.push({
      asset: b.jetton.symbol || b.jetton.name,
      qty,
      usd,
      where: 'wallet',
      price,
      change24h: parseDiff(b.price?.diff_24h?.USD),
    })
  }
  assets.sort((a, b) => (b.usd ?? 0) - (a.usd ?? 0))
  const total = assets.reduce((s, a) => s + (a.usd ?? 0), 0)
  return { value: Math.round(total * 100), assets }
}

/** add a wallet: read it first (so a wrong address fails right away), then save */
export async function addTonWallet(address: string, name: string): Promise<ExchangeHolding> {
  const data = await readWallet(address.trim())
  const draft: HoldingDraft = {
    kind: 'exchange',
    exchange: 'ton',
    address: address.trim(),
    name: name.trim() || 'Tonkeeper',
    platform: 'Tonkeeper',
    currency: 'USD',
    note: '',
    order: Date.now(),
    archived: false,
    parts: [],
    positions: [],
    syncedAt: Date.now(),
    error: null,
    ...data,
  }
  const id = await db.holdings.add(draft as ExchangeHolding)
  return { ...(draft as ExchangeHolding), id: String(id) }
}

/** refresh one wallet; a failure is kept on the holding and the old numbers stay */
export async function syncTon(h: ExchangeHolding): Promise<ExchangeHolding> {
  if (!h.address) throw new TonError('no address', 'address')
  if (useTonSync.getState().running[h.id]) return h
  setRunning(h.id, true)
  try {
    const data = await readWallet(h.address)
    const fresh = (await db.holdings.get(h.id)) as ExchangeHolding | undefined
    const next: ExchangeHolding = {
      ...(fresh ?? h),
      ...data,
      syncedAt: Date.now(),
      error: null,
    }
    await db.holdings.put(next)
    return next
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e)
    const cur = (await db.holdings.get(h.id)) as ExchangeHolding | undefined
    if (cur) await db.holdings.put({ ...cur, error: msg } as ExchangeHolding)
    throw e
  } finally {
    setRunning(h.id, false)
  }
}

/** when Savings opens: refresh wallets older than 5 minutes (one after another) */
export async function syncTonIfStale(maxAgeMs = 5 * 60_000): Promise<void> {
  if (!navigator.onLine) return
  for (const h of await tonHoldings())
    if (!h.archived && Date.now() - h.syncedAt >= maxAgeMs) await syncTon(h).catch(() => undefined)
}
