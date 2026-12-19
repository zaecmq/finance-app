import { create } from 'zustand'
import { db } from '../../shared/db/db'
import type { ExchangeHolding, HoldingDraft } from '../savings/types'
import { CHAIN_META, detectChain, type ChainKind } from './chains'
import { WalletError } from './net'
import { readWallet, type WalletRead } from './readers'

/** which wallets are being refreshed right now */
export const useWalletSync = create<{ running: Record<string, boolean> }>(() => ({ running: {} }))
const setRunning = (id: string, on: boolean) =>
  useWalletSync.setState((s) => ({ running: { ...s.running, [id]: on } }))

export const isAddressWallet = (h: ExchangeHolding) => h.exchange === 'wallet'

export async function addressWallets(): Promise<ExchangeHolding[]> {
  const all = await db.holdings.toArray()
  return all.filter(
    (h) => h.kind === 'exchange' && h.exchange === 'wallet' && !h.deletedAt,
  ) as ExchangeHolding[]
}

const toHolding = (r: WalletRead) => ({
  assets: r.assets,
  parts: r.parts,
  value: Math.round(r.assets.reduce((s, a) => s + (a.usd ?? 0), 0) * 100),
  error: r.failed.length ? `partial: ${r.failed.join(', ')}` : null,
})

/** add a wallet: read it first (a wrong address fails right away), then save */
export async function addAddressWallet(address: string, name: string): Promise<ExchangeHolding> {
  const a = address.trim()
  const chain = detectChain(a)
  if (!chain) throw new WalletError('unknown address', 'address')
  const existing = (await addressWallets()).find(
    (h) => h.address?.toLowerCase() === a.toLowerCase(),
  )
  if (existing) throw new WalletError('already added', 'other')
  const data = toHolding(await readWallet(chain, a))
  const draft: HoldingDraft = {
    kind: 'exchange',
    exchange: 'wallet',
    chain,
    address: a,
    name: name.trim() || CHAIN_META[chain].label.split(' / ')[0],
    platform: CHAIN_META[chain].label,
    currency: 'USD',
    note: '',
    order: Date.now(),
    archived: false,
    positions: [],
    syncedAt: Date.now(),
    ...data,
  }
  const id = await db.holdings.add(draft as ExchangeHolding)
  return { ...(draft as ExchangeHolding), id: String(id) }
}

/** refresh one wallet; a failure is kept on the holding and the old numbers stay */
export async function syncAddressWallet(h: ExchangeHolding): Promise<ExchangeHolding> {
  const chain = (h.chain ?? (h.address ? detectChain(h.address) : null)) as ChainKind | null
  if (!h.address || !chain) throw new WalletError('no address', 'address')
  if (useWalletSync.getState().running[h.id]) return h
  setRunning(h.id, true)
  try {
    const data = toHolding(await readWallet(chain, h.address))
    const fresh = (await db.holdings.get(h.id)) as ExchangeHolding | undefined
    const next: ExchangeHolding = { ...(fresh ?? h), ...data, syncedAt: Date.now() }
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
export async function syncAddressWalletsIfStale(maxAgeMs = 5 * 60_000): Promise<void> {
  if (!navigator.onLine) return
  for (const h of await addressWallets())
    if (!h.archived && Date.now() - h.syncedAt >= maxAgeMs)
      await syncAddressWallet(h).catch(() => undefined)
}
