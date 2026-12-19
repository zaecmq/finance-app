import { create } from 'zustand'
import { db } from '../../shared/db/db'
import type { ExchangeHolding, HoldingDraft } from '../savings/types'
import { readSecret } from '../security/secrets'
import { ExchangeError, proxyUrl } from './api'
import { EXCHANGE_IDS, EXCHANGES, type ExchangeId } from './meta'
import { readBinance, readOkx, readWhitebit, type ExchangeRead, type Keys } from './readers'

/** which exchanges are being refreshed right now */
export const useExchangeSync = create<{ running: Partial<Record<ExchangeId, boolean>> }>(() => ({
  running: {},
}))
const setRunning = (id: ExchangeId, on: boolean) =>
  useExchangeSync.setState((s) => ({ running: { ...s.running, [id]: on } }))

/** the holding that mirrors an exchange account (at most one per exchange) */
export async function exchangeHolding(id: ExchangeId): Promise<ExchangeHolding | undefined> {
  const all = await db.holdings.toArray()
  return all.find((h) => h.kind === 'exchange' && h.exchange === id && !h.deletedAt) as
    ExchangeHolding | undefined
}

export async function exchangeKeys(id: ExchangeId): Promise<Keys | null> {
  const [key, secret, pass] = await Promise.all(
    EXCHANGES[id].fields.map((f) => readSecret(f.secret)),
  )
  if (!key || !secret || (id === 'okx' && !pass)) return null
  return { proxy: await proxyUrl(), key, secret, pass: pass ?? undefined }
}

const READ: Record<ExchangeId, (k: Keys) => Promise<ExchangeRead>> = {
  okx: readOkx,
  binance: readBinance,
  whitebit: readWhitebit,
}

/** read the exchange and save it into its holding (created on the first sync) */
export async function syncExchange(id: ExchangeId, keys?: Keys): Promise<ExchangeHolding> {
  if (useExchangeSync.getState().running[id]) throw new ExchangeError('busy', 'api')
  setRunning(id, true)
  try {
    const k = keys ?? (await exchangeKeys(id))
    if (!k) throw new ExchangeError('not set up', 'setup')
    const r = await READ[id](k)
    // the exchange's own valuation of every account is the total; without it — the coins
    const total = r.parts.length
      ? r.parts.reduce((s, p) => s + p.usd, 0)
      : r.assets.reduce((s, a) => s + (a.usd ?? 0), 0)
    const data = {
      value: Math.round(total * 100),
      parts: r.parts,
      assets: r.assets,
      positions: r.positions,
      syncedAt: Date.now(),
      error: null,
    }
    const existing = await exchangeHolding(id)
    if (existing) {
      const next: ExchangeHolding = { ...existing, ...data }
      await db.holdings.put(next)
      return next
    }
    const draft: HoldingDraft = {
      kind: 'exchange',
      exchange: id,
      name: EXCHANGES[id].name,
      platform: EXCHANGES[id].name,
      currency: 'USD',
      note: '',
      order: Date.now(),
      archived: false,
      ...data,
    }
    const newId = await db.holdings.add(draft as ExchangeHolding)
    return { ...(draft as ExchangeHolding), id: String(newId) }
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e)
    const h = await exchangeHolding(id).catch(() => undefined)
    if (h) await db.holdings.put({ ...h, error: msg } as ExchangeHolding)
    throw e
  } finally {
    setRunning(id, false)
  }
}

/** when Savings opens: refresh connected exchanges older than 5 minutes */
export async function syncExchangesIfStale(maxAgeMs = 5 * 60_000): Promise<void> {
  if (!navigator.onLine) return
  for (const id of EXCHANGE_IDS) {
    const h = await exchangeHolding(id)
    if (!h || h.archived || Date.now() - h.syncedAt < maxAgeMs) continue
    await syncExchange(id).catch(() => undefined)
  }
}
