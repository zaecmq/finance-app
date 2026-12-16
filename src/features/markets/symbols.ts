import type { CryptoHolding } from '../savings/types'

/** quick picks on the Markets page (TradingView symbols) */
export const PRESETS: { label: string; symbol: string }[] = [
  { label: 'USD/UAH', symbol: 'FX_IDC:USDUAH' },
  { label: 'EUR/UAH', symbol: 'FX_IDC:EURUAH' },
  { label: 'EUR/USD', symbol: 'FX:EURUSD' },
  { label: 'BTC', symbol: 'BINANCE:BTCUSDT' },
  { label: 'ETH', symbol: 'BINANCE:ETHUSDT' },
  { label: 'SOL', symbol: 'BINANCE:SOLUSDT' },
  { label: 'S&P 500', symbol: 'FOREXCOM:SPXUSD' },
  { label: 'Nasdaq 100', symbol: 'FOREXCOM:NSXUSD' },
  { label: 'Gold', symbol: 'OANDA:XAUUSD' },
  { label: 'Apple', symbol: 'NASDAQ:AAPL' },
  { label: 'Tesla', symbol: 'NASDAQ:TSLA' },
  { label: 'Nvidia', symbol: 'NASDAQ:NVDA' },
]

const STABLE = /^(USDT|USDC|DAI|FDUSD|TUSD|BUSD)$/i

/** TradingView symbol for a coin or share the user holds (null when there is nothing to chart) */
export function tvSymbolFor(h: Pick<CryptoHolding, 'symbol' | 'coinId' | 'market'>): string | null {
  const sym = h.symbol.toUpperCase()
  if (h.market !== 'stock') return STABLE.test(sym) ? null : `BINANCE:${sym}USDT`
  if (h.coinId.startsWith('stk:bingx:')) return `BINGX:${sym.replace('-', '')}`
  return sym
}
