import { addDays, addMonths } from 'date-fns'
import type {
  BondHolding,
  BondLot,
  CryptoHolding,
  CryptoLot,
  DepositHolding,
  EarnHolding,
  ExchangeHolding,
  Holding,
  TopUp,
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
  /** top-ups after opening, any order */
  adds?: TopUp[]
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
  /** principal + top-ups made so far */
  invested: number
}

function accrue(i: AccrualInput): AccrualResult {
  const r = i.rate / 100
  const keep = 1 - i.tax
  const yearMs = 365 * DAY
  // top-ups on or before the start simply increase the opening amount
  const adds = (i.adds ?? []).filter((a) => a.amount !== 0).sort((a, b) => a.date - b.date)
  let P = i.principal + adds.filter((a) => a.date <= i.start).reduce((s, a) => s + a.amount, 0)
  const later = adds.filter((a) => a.date > i.start)
  let ai = 0
  let prev = i.start
  let paid = 0
  let capitalized = 0
  let accrued = 0
  let perSecond = 0
  let current = false
  const events: PayoutEvent[] = []
  const limit = i.end ?? i.horizon

  /** interest for [from, to) with top-ups inside, advancing P; returns gross */
  const integrate = (from: number, to: number) => {
    let g = 0
    let t = from
    while (ai < later.length && later[ai].date < to) {
      const d = later[ai].date
      if (d > t) {
        g += (P * r * (d - t)) / yearMs
        t = d
      }
      P += later[ai].amount
      ai++
    }
    g += (P * r * (to - t)) / yearMs
    return g
  }

  for (let k = 1; k < 20000; k++) {
    let b = i.boundary(k)
    if (i.end !== null && b > i.end) b = i.end
    if (b <= prev) break
    const open = i.end === null && b > limit
    if (i.now >= prev && i.now < b) {
      // running period: accrue up to "now" (top-ups up to now are applied to P)
      const g = integrate(prev, i.now)
      accrued = g * keep
      perSecond = ((P * r * keep) / yearMs) * 1000
      current = true
      if (open) break
      const gross = g + integrate(i.now, b)
      pushPeriod(b, gross)
    } else {
      if (open) break
      pushPeriod(b, integrate(prev, b))
    }
    prev = b
    if (i.end !== null && b >= i.end) break
  }

  function pushPeriod(b: number, gross: number) {
    const net = gross * keep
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
  }

  // apply any remaining top-ups (after the last boundary) to the final amount
  while (ai < later.length) P += later[ai++].amount

  const invested =
    i.principal + adds.filter((a) => a.date <= i.now).reduce((s, a) => s + a.amount, 0)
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
      invested: i.principal,
    }
  }
  // value now = principal incl. top-ups/capitalisation so far + accrued in the running period
  const nowPrincipal = invested + capitalized
  return {
    events,
    value: current ? nowPrincipal + accrued : P,
    accrued: current ? accrued : 0,
    perSecond: current ? perSecond : 0,
    paid,
    capitalized,
    finalPrincipal: P,
    matured,
    invested,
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
    adds: h.topUps,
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
    invested: a.invested,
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
    adds: h.topUps,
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
    invested: a.invested,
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

/** Purchases of a bond position (older records have just one). */
export function bondLots(h: BondHolding): BondLot[] {
  return h.lots?.length ? h.lots : [{ qty: h.quantity, price: h.price, date: h.purchaseDate }]
}

/** Totals kept on the record for older code: quantity, average price, first purchase date. */
export function bondTotals(lots: BondLot[]): {
  quantity: number
  price: number
  purchaseDate: number
} {
  const quantity = lots.reduce((s, l) => s + l.qty, 0)
  const cost = lots.reduce((s, l) => s + l.qty * l.price, 0)
  return {
    quantity,
    price: quantity ? Math.round(cost / quantity) : 0,
    purchaseDate: Math.min(...lots.map((l) => l.date)),
  }
}

export function computeBond(h: BondHolding, now: number): HoldingState {
  const lots = bondLots(h).filter((l) => l.qty > 0)
  const first = Math.min(...lots.map((l) => l.date))
  const dates = bondCouponDates({ ...h, purchaseDate: first })
  const couponPerBond = (h.nominal * h.couponRate) / 100 / Math.max(1, h.couponsPerYear)
  const keep = 1 - h.taxRate
  // a coupon is paid on every bond held before the coupon date
  const heldAt = (d: number) => lots.filter((l) => l.date < d).reduce((s, l) => s + l.qty, 0)

  const events: PayoutEvent[] = dates
    .filter((d) => d > first && d <= h.maturityDate)
    .map((date) => {
      const gross = couponPerBond * heldAt(date)
      return {
        holdingId: h.id,
        date,
        amount: gross * keep,
        gross,
        kind: 'coupon' as const,
        currency: h.currency,
      }
    })
    .filter((e) => e.gross > 0)
  const totalQty = lots.reduce((s, l) => s + l.qty, 0)
  const redemption = h.nominal * totalQty
  events.push({
    holdingId: h.id,
    date: h.maturityDate,
    amount: redemption,
    gross: redemption,
    kind: 'redemption',
    currency: h.currency,
  })

  const bought = lots.filter((l) => l.date <= now)
  const invested = bought.reduce((s, l) => s + l.qty * l.price, 0)
  const matured = now >= h.maturityDate
  const paid = events
    .filter((e) => e.kind === 'coupon' && e.date <= now)
    .reduce((s, e) => s + e.amount, 0)

  // accrued coupon: each purchase accrues from max(its date, previous coupon) to the next coupon
  let accrued = 0
  let perSecond = 0
  const nextC = dates.find((d) => d > now)
  if (!matured && nextC !== undefined) {
    const prevCoupon = Math.max(-Infinity, ...dates.filter((d) => d <= now))
    for (const l of bought) {
      const from = Math.max(l.date, prevCoupon)
      if (nextC <= from) continue
      const ps = (couponPerBond * l.qty * keep) / ((nextC - from) / 1000)
      perSecond += ps
      accrued += ps * ((now - from) / 1000)
    }
  }
  // the discount/premium vs nominal is earned gradually until maturity, per purchase
  const amortized = bought.reduce((s, l) => {
    const life = h.maturityDate - l.date
    const share = life > 0 ? Math.min(1, Math.max(0, (now - l.date) / life)) : 1
    return s + (h.nominal - l.price) * l.qty * share
  }, 0)

  const ytm = xirr([
    ...lots.map((l) => ({ amount: -l.qty * l.price, date: l.date })),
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
    qty: bought.reduce((s, l) => s + l.qty, 0),
  }
}

export function computeCrypto(
  h: CryptoHolding,
  prices: Record<string, number> | undefined,
  changes?: Record<string, number>,
): HoldingState {
  const qty = Number(h.quantity) || 0
  const price =
    prices?.[h.coinId] ?? (h.manualPrice && h.manualPrice > 0 ? h.manualPrice : undefined)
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
    case 'exchange':
      return computeExchange(h)
  }
}

/** A synced exchange account: its total is what the exchange reported last time. */
export function computeExchange(h: ExchangeHolding): HoldingState {
  const invested = h.invested ?? 0
  const pnl = h.invested ? h.value - invested : undefined
  return {
    value: h.value,
    invested,
    accrued: 0,
    perSecond: 0,
    paid: 0,
    earned: pnl ?? 0,
    next: null,
    events: [],
    matured: false,
    pnl,
    pnlPct: pnl !== undefined && invested > 0 ? pnl / invested : undefined,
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
