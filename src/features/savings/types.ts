import type { BaseEntity } from '../../shared/db/types'

export type HoldingKind = 'deposit' | 'bond' | 'earn' | 'crypto' | 'exchange'

interface HoldingBase extends BaseEntity {
  kind: HoldingKind
  name: string
  /** bank / app / exchange, free text (monobank, Дія, ICU, Binance…) */
  platform: string
  currency: string
  note: string
  order: number
  archived: boolean
}

/** Bank deposit or a savings account in any currency. */
export interface DepositHolding extends HoldingBase {
  kind: 'deposit'
  /** minor units */
  principal: number
  /** % per year, e.g. 16 */
  rate: number
  /** ms */
  startDate: number
  termMonths: number
  /** interest is added to the deposit amount */
  capitalization: boolean
  payout: 'monthly' | 'end'
  /** 0.23 = 23 % */
  taxRate: number
  /** money added later ("докинути") */
  topUps?: TopUp[]
}

/** Government bonds (ОВДП / military bonds) in UAH, USD or EUR. */
export interface BondHolding extends HoldingBase {
  kind: 'bond'
  /** ISIN or series, optional */
  isin: string
  quantity: number
  /** per bond, minor units (usually 1000 UAH / 1000 USD) */
  nominal: number
  /** price paid per bond, minor units */
  price: number
  purchaseDate: number
  /** coupon % per year */
  couponRate: number
  couponsPerYear: number
  maturityDate: number
  /** explicit coupon dates (ms). Empty → generated backwards from maturity. */
  couponDates: number[]
  taxRate: number
  /**
   * Individual purchases. When present, quantity / price / purchaseDate above are
   * kept as totals (sum, average price, first date) for older code.
   */
  lots?: BondLot[]
}

export interface BondLot {
  qty: number
  /** price per bond, minor units */
  price: number
  date: number
}

export interface TopUp {
  date: number
  /** minor units; negative = withdrawal */
  amount: number
}

/** Crypto "Earn" / savings product: stablecoin or coin earning a % per year. */
export interface EarnHolding extends HoldingBase {
  kind: 'earn'
  /** minor units of `currency` (USDT, USDC, USD…) */
  amount: number
  /** % per year */
  apr: number
  startDate: number
  /** null = flexible, no end */
  endDate: number | null
  accrual: 'daily' | 'weekly' | 'monthly'
  /** interest is added to the amount (auto-compound) */
  compounding: boolean
  taxRate: number
  topUps?: TopUp[]
}

/**
 * A coin in the crypto portfolio, priced live — or a share / ETF (market: 'stock').
 * Shares reuse everything coins have (purchases, average price, P&L); only the price
 * source differs, encoded in `coinId` as "stk:<source>:<symbol>" (see stockKey()).
 */
export interface CryptoHolding extends HoldingBase {
  kind: 'crypto'
  /** CoinGecko coin id, e.g. "bitcoin"; for shares "stk:finnhub:AAPL" / "stk:bingx:AAPLX-USDT" / "stk:manual:AAPL" */
  coinId: string
  /** 'stock' for shares / ETFs; missing = a coin */
  market?: 'crypto' | 'stock'
  /** shares priced by hand: the last price in USD */
  manualPrice?: number
  symbol: string
  /** decimal string to keep precision, e.g. "0.01534" */
  quantity: string
  /** average buy price in USD per coin (computed from `lots` when they exist) */
  avgPrice: number
  /** individual purchases: how many coins and how many dollars were paid */
  lots?: CryptoLot[]
}

export interface CryptoLot {
  /** decimal string, e.g. "0.01" */
  qty: string
  /** total paid in USD for this purchase */
  cost: number
}

/**
 * A synced account in USD: a crypto exchange (BingX, through its API) or a TON wallet
 * (Tonkeeper, read by its public address through TonAPI).
 */
export interface ExchangeHolding extends HoldingBase {
  kind: 'exchange'
  /** bingx: the exchange · ton: a TON wallet · wallet: another wallet read by its address */
  exchange: 'bingx' | 'okx' | 'binance' | 'whitebit' | 'ton' | 'wallet'
  /** wallets: the public address (read-only) */
  address?: string
  /** 'wallet': which kind of address (Ethereum-type, Tron, Bitcoin, Solana) */
  chain?: 'evm' | 'tron' | 'btc' | 'sol'
  /** total in USD cents */
  value: number
  /** what I put in, USD cents (entered by hand, optional) → P&L */
  invested?: number
  /** by account inside the exchange (spot, futures, earn…) */
  parts: { type: string; usd: number }[]
  /** coins: on the exchange's spot / funding accounts, or in the wallet */
  assets: {
    asset: string
    qty: number
    usd: number | null
    /** where it lies: an exchange account (spot, funding, trading, earn, WhiteBIT main /
     *  collateral) or a wallet */
    where: 'spot' | 'fund' | 'trade' | 'earn' | 'main' | 'collateral' | 'wallet'
    /** wallet: price in USD and its change over 24 hours, % */
    price?: number
    change24h?: number
    /** wallet: the network the coin is on (Ethereum, Base, Tron…) */
    net?: string
  }[]
  /** open perpetual futures positions */
  positions: {
    symbol: string
    side: string
    qty: number
    entry: number
    pnl: number
    leverage: number
    liq: number | null
  }[]
  syncedAt: number
  /** last sync problem, if any */
  error?: string | null
}

/** a wallet read by its address (TON or another network), not an exchange account */
export const isWalletHolding = (h: ExchangeHolding) =>
  h.exchange === 'ton' || h.exchange === 'wallet'

export type Holding = DepositHolding | BondHolding | EarnHolding | CryptoHolding | ExchangeHolding

export type StockSource = 'finnhub' | 'bingx' | 'manual'
export const stockKey = (source: StockSource, symbol: string) => `stk:${source}:${symbol}`
export const isStock = (h: Holding): h is CryptoHolding =>
  h.kind === 'crypto' && h.market === 'stock'

export interface NetWorthSnapshot {
  /** yyyy-MM-dd */
  date: string
  /** UAH minor units */
  netWorth: number
  accounts: number
  savings: number
  /** loans + debts I owe minus what others owe me (since v0.4) */
  debts?: number
  updatedAt: number
}

type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never
/** A holding before it is saved (metadata is filled in by the database hooks). */
export type HoldingDraft = DistributiveOmit<Holding, 'id' | 'createdAt' | 'updatedAt'>
