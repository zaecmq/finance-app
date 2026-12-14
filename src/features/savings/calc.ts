import { addDays, addMonths } from 'date-fns'
import type {
  BondHolding,
  CryptoHolding,
  CryptoLot,
  DepositHolding,
  EarnHolding,
  Holding,
} from './types'

/**
 * All savings maths lives here (pure functions, unit-tested).
 * Amounts are minor units of the holding's currency, kept as floats while
 * accruing so the live counter can tick smoothly; round only for display.
 * Interest uses actual days / 365 — the convention Ukrainian banks use.
 */

const DAY = 86_400_000

export type EventKind = 'interest' | 'capitalization' | 'coupon' | 'principal' | 'redemption'

export interface PayoutEvent {
  holdingId: string
  date: number
  /** net of tax, minor units */
  amount: number
  gross: number
  kind: EventKind
  currency: string
}

export interface HoldingState {
  /** current worth incl. interest accrued so far (net), minor units */
  value: number
  invested: number
  /** net interest accrued in the current period, not yet paid */
  accrued: number
  /** how fast `accrued` grows, minor units per second */
  perSecond: number
  /** paid out (to the card/wallet) so far, net */
  paid: number
  /** everything earned so far: paid + capitalised + accrued (+ price change for crypto) */
  earned: number
  next: PayoutEvent | null
  events: PayoutEvent[]
  /** what you'll have received in total by the end (deposit/bond) */
  endTotal?: number
  endDate?: number
  /** bonds: yield to maturity, fraction per year */
  ytm?: number
  matured: boolean
  /** crypto */
  price?: number
  pnl?: number
  pnlPct?: number
  priceMissing?: boolean
  /** crypto: % price change over 24 h */
  change24h?: number
  /** crypto: coins held */
  qty?: number
}

interface AccrualInput {
  id: string
  currency: string
  principal: number
  /** % per year */
  rate: number
  start: number
  /** null = open-ended */
  end: number | null
  boundary: (k: number) => number
  capitalize: boolean
  tax: number
  now: number
  /** for open-ended products: how far ahead to list events */
  horizon: number
}

interface AccrualResult {
  events: PayoutEvent[]
  value: number
  accrued: number
  perSecond: number
  paid: number
  capitalized: number
  finalPrincipal: number
  matured: boolean
}

function accrue(i: AccrualInput): AccrualResult {
  const r = i.rate / 100
  const keep = 1 - i.tax
  let P = i.principal
  let prev = i.start
  let paid = 0
  let capitalized = 0
  let cur: { P: number; prev: number; next: number } | null = null
  const events: PayoutEvent[] = []
  const limit = i.end ?? i.horizon

  for (let k = 1; k < 20000; k++) {
    let b = i.boundary(k)
    if (i.end !== null && b > i.end) b = i.end
    if (b <= prev) break
    if (i.end === null && b > limit) {
      // open-ended: still need the running period that contains "now"
      if (i.now >= prev && i.now < b) cur = { P, prev, next: b }
      break
    }
    const gross = (P * r * ((b - prev) / DAY)) / 365
    const net = gross * keep
    if (i.now >= prev && i.now < b) cur = { P, prev, next: b }
    events.push({
      holdingId: i.id,
      date: b,
      amount: net,
      gross,
      kind: i.capitalize ? 'capitalization' : 'interest',
      currency: i.currency,
    })
    if (b <= i.now) {
      if (i.capitalize) capitalized += net
      else paid += net
    }
    if (i.capitalize) P += net
    prev = b
    if (i.end !== null && b >= i.end) break
  }

  const matured = i.end !== null && i.now >= i.end
  if (i.now < i.start) {
    return {
      events,
      value: i.principal,
      accrued: 0,
      perSecond: 0,
      paid: 0,
      capitalized: 0,
      finalPrincipal: P,
      matured,
    }
  }
  if (!cur) {
    // after the last boundary
    return {
      events,
      value: P,
      accrued: 0,
      perSecond: 0,
      paid,
      capitalized,
      finalPrincipal: P,
      matured,
    }
  }
  const perSecond = (cur.P * r * keep) / 365 / 86_400
  const accrued = perSecond * ((i.now - cur.prev) / 1000)
  return {
    events,
    value: cur.P + accrued,
    accrued,
    perSecond,
    paid,
    capitalized,
    finalPrincipal: P,
    matured,
  }
}

const nextEvent = (events: PayoutEvent[], now: number) => events.find((e) => e.date > now) ?? null

export function depositEnd(h: Pick<DepositHolding, 'startDate' | 'termMonths'>): number {
  return addMonths(h.startDate, h.termMonths).getTime()
}

export function computeDeposit(h: DepositHolding, now: number): HoldingState {
  const end = depositEnd(h)
  const periodic = h.payout === 'monthly' || h.capitalization
  const a = accrue({
    id: h.id,
    currency: h.currency,
    principal: h.principal,
    rate: h.rate,
    start: h.startDate,
    end,
    boundary: (k) => (periodic ? addMonths(h.startDate, k).getTime() : end),
    capitalize: h.capitalization,
    tax: h.taxRate,
    now,
    horizon: end,
  })
  const events = [
    ...a.events,
    {
      holdingId: h.id,
      date: end,
      amount: a.finalPrincipal,
      gross: a.finalPrincipal,
      kind: 'principal' as const,
      currency: h.currency,
    },
  ]
  const interestPaid = a.events
    .filter((e) => e.kind === 'interest')
    .reduce((s, e) => s + e.amount, 0)
  return {
    value: a.matured ? a.finalPrincipal : a.value,
    invested: h.principal,
    accrued: a.accrued,
    perSecond: a.perSecond,
    paid: a.paid,
    earned: a.paid + a.capitalized + a.accrued,
    next: nextEvent(events, now),
    events,
    endTotal: a.finalPrincipal + interestPaid,
    endDate: end,
    matured: a.matured,
  }
}

export function computeEarn(h: EarnHolding, now: number): HoldingState {
  const step = (k: number) =>
    h.accrual === 'daily'
      ? addDays(h.startDate, k).getTime()
      : h.accrual === 'weekly'
        ? addDays(h.startDate, 7 * k).getTime()
        : addMonths(h.startDate, k).getTime()
  const a = accrue({
    id: h.id,
    currency: h.currency,
    principal: h.amount,
    rate: h.apr,
    start: h.startDate,
    end: h.endDate,
    boundary: step,
    capitalize: h.compounding,
    tax: h.taxRate,
    now,
    horizon: Math.max(now, h.startDate) + 400 * DAY,
  })
  const events = [...a.events]
  if (h.endDate !== null) {
    events.push({
      holdingId: h.id,
      date: h.endDate,
      amount: a.finalPrincipal,
      gross: a.finalPrincipal,
      kind: 'principal',
      currency: h.currency,
    })
  }
  return {
    value: a.value,
    invested: h.amount,
    accrued: a.accrued,
    perSecond: a.perSecond,
    paid: a.paid,
    earned: a.paid + a.capitalized + a.accrued,
    next: nextEvent(events, now),
    events,
    endDate: h.endDate ?? undefined,
    matured: a.matured,
  }
}

/** Coupon dates: the explicit list, or every 12/n months going back from maturity. */
export function bondCouponDates(
  h: Pick<BondHolding, 'couponDates' | 'maturityDate' | 'purchaseDate' | 'couponsPerYear'>,
): number[] {
  if (h.couponDates.length) return [...h.couponDates].sort((a, b) => a - b)
  const months = Math.max(1, Math.round(12 / Math.max(1, h.couponsPerYear)))
  const out: number[] = []
  for (let k = 0; k < 400; k++) {
    const d = addMonths(h.maturityDate, -months * k).getTime()
    out.push(d)
    if (d <= h.purchaseDate) break // keep one date before purchase: start of the running period
  }
  return out.sort((a, b) => a - b)
}

export function computeBond(h: BondHolding, now: number): HoldingState {
  const dates = bondCouponDates(h)
  const couponPerBond = (h.nominal * h.couponRate) / 100 / Math.max(1, h.couponsPerYear)
  const grossCoupon = couponPerBond * h.quantity
  const netCoupon = grossCoupon * (1 - h.taxRate)
  const paidDates = dates.filter((d) => d > h.purchaseDate && d <= h.maturityDate)
  const events: PayoutEvent[] = paidDates.map((date) => ({
    holdingId: h.id,
    date,
    amount: netCoupon,
    gross: grossCoupon,
    kind: 'coupon',
    currency: h.currency,
  }))
  const redemption = h.nominal * h.quantity
  events.push({
    holdingId: h.id,
    date: h.maturityDate,
    amount: redemption,
    gross: redemption,
    kind: 'redemption',
    currency: h.currency,
  })

  const invested = h.price * h.quantity
  const matured = now >= h.maturityDate
  const paid = events
    .filter((e) => e.kind === 'coupon' && e.date <= now)
    .reduce((s, e) => s + e.amount, 0)

  let accrued = 0
  let perSecond = 0
  if (now >= h.purchaseDate && !matured) {
    const prevC = Math.max(h.purchaseDate, ...dates.filter((d) => d <= now))
    const nextC = dates.find((d) => d > now)
    if (nextC !== undefined && nextC > prevC) {
      perSecond = netCoupon / ((nextC - prevC) / 1000)
      accrued = perSecond * ((now - prevC) / 1000)
    }
  }
  // the discount/premium vs nominal is earned gradually until maturity
  const life = h.maturityDate - h.purchaseDate
  const share = life > 0 ? Math.min(1, Math.max(0, (now - h.purchaseDate) / life)) : 1
  const amortized = (redemption - invested) * share

  const ytm = xirr([
    { amount: -invested, date: h.purchaseDate },
    ...events.map((e) => ({ amount: e.amount, date: e.date })),
  ])

  return {
    value: matured ? 0 : invested + amortized + accrued,
    invested,
    accrued,
    perSecond,
    paid,
    earned: paid + accrued + amortized,
    next: nextEvent(events, now),
    events,
    endTotal: events.reduce((s, e) => s + e.amount, 0),
    endDate: h.maturityDate,
    ytm: ytm ?? undefined,
    matured,
  }
}

export function computeCrypto(
  h: CryptoHolding,
  prices: Record<string, number> | undefined,
  changes?: Record<string, number>,
): HoldingState {
  const qty = Number(h.quantity) || 0
  const price = prices?.[h.coinId]
  const invested = qty * h.avgPrice * 100
  const value = price !== undefined ? qty * price * 100 : invested
  const pnl = value - invested
  return {
    value,
    invested,
    accrued: 0,
    perSecond: 0,
    paid: 0,
    earned: price !== undefined ? pnl : 0,
    next: null,
    events: [],
    matured: false,
    price,
    pnl: price !== undefined ? pnl : undefined,
    pnlPct: price !== undefined && invested > 0 ? pnl / invested : undefined,
    priceMissing: price === undefined,
    change24h: changes?.[h.coinId],
    qty,
  }
}

export function computeHolding(
  h: Holding,
  now: number,
  prices?: Record<string, number>,
  changes?: Record<string, number>,
): HoldingState {
  switch (h.kind) {
    case 'deposit':
      return computeDeposit(h, now)
    case 'bond':
      return computeBond(h, now)
    case 'earn':
      return computeEarn(h, now)
    case 'crypto':
      return computeCrypto(h, prices, changes)
  }
}

/** Upcoming payouts across holdings: a few per holding, merged by date. */
export function upcomingPayouts(
  states: { holding: Holding; state: HoldingState }[],
  now: number,
  limit = 5,
  perHolding = 3,
): PayoutEvent[] {
  return states
    .filter(({ holding }) => !holding.archived)
    .flatMap(({ state }) =>
      state.events.filter((e) => e.date > now && e.kind !== 'capitalization').slice(0, perHolding),
    )
    .sort((a, b) => a.date - b.date)
    .slice(0, limit)
}

/** Internal rate of return for irregular cash flows (annualised, actual/365). */
export function xirr(flows: { amount: number; date: number }[]): number | null {
  if (flows.length < 2) return null
  const t0 = Math.min(...flows.map((f) => f.date))
  const years = flows.map((f) => (f.date - t0) / DAY / 365)
  const f = (r: number) => flows.reduce((s, cf, i) => s + cf.amount / (1 + r) ** years[i], 0)
  const df = (r: number) =>
    flows.reduce((s, cf, i) => s - (years[i] * cf.amount) / (1 + r) ** (years[i] + 1), 0)

  let r = 0.1
  for (let i = 0; i < 50; i++) {
    const v = f(r)
    const d = df(r)
    if (!Number.isFinite(v) || !Number.isFinite(d) || d === 0) break
    const next = r - v / d
    if (Math.abs(next - r) < 1e-10) return next > -0.999 ? next : null
    r = next
    if (r <= -0.999) break
  }
  // fallback: bisection
  let lo = -0.99
  let hi = 10
  if (f(lo) * f(hi) > 0) return null
  for (let i = 0; i < 200; i++) {
    const mid = (lo + hi) / 2
    if (f(lo) * f(mid) <= 0) hi = mid
    else lo = mid
  }
  return (lo + hi) / 2
}

/** Decimal string without float noise: 0.30000000000000004 → "0.3" */
export function formatQty(n: number): string {
  return String(Number(n.toFixed(10)))
}

/** Total coins, total dollars paid and the resulting average price. */
export function summarizeLots(lots: CryptoLot[]): { qty: number; cost: number; avg: number } {
  let qty = 0
  let cost = 0
  for (const l of lots) {
    const q = Number(l.qty)
    if (!(q > 0)) continue
    qty += q
    cost += Math.max(0, l.cost || 0)
  }
  qty = Number(qty.toFixed(10))
  return { qty, cost, avg: qty > 0 ? cost / qty : 0 }
}
