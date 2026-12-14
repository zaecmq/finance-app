import type { FinanceDB } from '../../shared/db/db'
import { bondLots, bondTotals, formatQty, summarizeLots } from './calc'
import type { BondHolding, CryptoHolding, CryptoLot, Holding, HoldingDraft } from './types'

/**
 * "Stacking": the same coin or the same bond issue is one position with several purchases,
 * not separate rows (like an exchange or Tonkeeper shows it).
 */

export function stackKey(
  h: Pick<Holding, 'kind' | 'archived' | 'deletedAt'> & Partial<Holding>,
): string | null {
  if (h.deletedAt || h.archived) return null
  if (h.kind === 'crypto') return `crypto:${(h as CryptoHolding).coinId}`
  if (h.kind === 'bond') {
    const b = h as BondHolding
    return b.isin?.trim()
      ? `bond:${b.isin.trim().toUpperCase()}`
      : `bond:${b.currency}:${b.maturityDate}:${b.couponRate}:${b.nominal}`
  }
  return null
}

export function cryptoLots(h: Pick<CryptoHolding, 'lots' | 'quantity' | 'avgPrice'>): CryptoLot[] {
  return h.lots?.length ? h.lots : [{ qty: h.quantity, cost: Number(h.quantity) * h.avgPrice }]
}

export function withCryptoLots<T extends CryptoHolding | (HoldingDraft & { kind: 'crypto' })>(
  h: T,
  lots: CryptoLot[],
): T {
  const s = summarizeLots(lots)
  return { ...h, lots, quantity: formatQty(s.qty), avgPrice: s.avg }
}

export function withBondLots<T extends BondHolding | (HoldingDraft & { kind: 'bond' })>(
  h: T,
  lots: BondHolding['lots'] & object,
): T {
  return { ...h, lots, ...bondTotals(lots) }
}

/** Purchases of `other` appended to `target`. */
export function mergeHoldings<T extends Holding>(target: T, other: Holding | HoldingDraft): T {
  if (target.kind === 'crypto' && other.kind === 'crypto') {
    return withCryptoLots(target, [
      ...cryptoLots(target),
      ...cryptoLots(other as CryptoHolding),
    ]) as T
  }
  if (target.kind === 'bond' && other.kind === 'bond') {
    return withBondLots(target, [...bondLots(target), ...bondLots(other as BondHolding)]) as T
  }
  return target
}

/** Groups of duplicates: the oldest record keeps everything, the rest are removed. */
export function planStacking(holdings: Holding[]): { keep: Holding; remove: string[] }[] {
  const groups = new Map<string, Holding[]>()
  for (const h of holdings) {
    const k = stackKey(h)
    if (!k) continue
    groups.set(k, [...(groups.get(k) ?? []), h])
  }
  const plans: { keep: Holding; remove: string[] }[] = []
  for (const list of groups.values()) {
    if (list.length < 2) continue
    const [first, ...rest] = [...list].sort((a, b) => a.createdAt - b.createdAt)
    plans.push({
      keep: rest.reduce<Holding>((acc, h) => mergeHoldings(acc, h), first),
      remove: rest.map((h) => h.id),
    })
  }
  return plans
}

/** Merge duplicates already in the database (e.g. two "Zcash" rows). Returns how many were merged. */
export async function stackDuplicates(db: FinanceDB): Promise<number> {
  return db.transaction('rw', db.holdings, async () => {
    const all = (await db.holdings.toArray()).filter((h) => !h.deletedAt)
    const plans = planStacking(all)
    const now = Date.now()
    for (const p of plans) {
      await db.holdings.put(p.keep)
      for (const id of p.remove) await db.holdings.update(id, { deletedAt: now })
    }
    return plans.reduce((s, p) => s + p.remove.length, 0)
  })
}

/** Save a new holding, or add its purchases to an existing position with the same coin / bond. */
export async function addOrStack(
  db: FinanceDB,
  draft: HoldingDraft,
): Promise<{ id: string; stackedInto?: string }> {
  const key = stackKey({ ...draft, deletedAt: null })
  if (key) {
    const all = (await db.holdings.toArray()).filter((h) => !h.deletedAt)
    const existing = all.find((h) => stackKey(h) === key)
    if (existing) {
      await db.holdings.put(mergeHoldings(existing, draft))
      return { id: existing.id, stackedInto: existing.name }
    }
  }
  const id = await db.holdings.add(draft as Holding)
  return { id }
}
