import { describe, expect, it } from 'vitest'
import { hmacHex, normalizeProxy, paramString } from './api'
import { computeCrypto, computeExchange } from '../savings/calc'
import { tvSymbolFor } from '../markets/symbols'
import type { CryptoHolding, ExchangeHolding } from '../savings/types'

describe('BingX signing', () => {
  it('sorts params and signs like the docs', async () => {
    const q = paramString({ timestamp: 1696751141337, symbol: 'BTC-USDT', recvWindow: 0 })
    expect(q).toBe('recvWindow=0&symbol=BTC-USDT&timestamp=1696751141337')
    // echo -n '<q>' | openssl dgst -sha256 -hmac SECRET
    expect(await hmacHex('SECRET', q)).toBe(
      'f3783e7b647afece182b07be48042f23c7849f918e8babf309f60d0d0ac22823',
    )
  })
  it('normalizes the worker address', () => {
    expect(normalizeProxy(' finance-bingx.me.workers.dev/ ')).toBe(
      'https://finance-bingx.me.workers.dev',
    )
  })
})

const base = {
  id: 'x',
  name: 'n',
  platform: '',
  currency: 'USD',
  note: '',
  order: 0,
  archived: false,
  createdAt: 0,
  updatedAt: 0,
}

describe('stocks and exchange in savings', () => {
  it('a manual share uses its own price', () => {
    const h: CryptoHolding = {
      ...base,
      kind: 'crypto',
      market: 'stock',
      coinId: 'stk:manual:AAPL',
      symbol: 'AAPL',
      quantity: '2',
      avgPrice: 150,
      manualPrice: 200,
    }
    const s = computeCrypto(h, {})
    expect(s.value).toBe(40000)
    expect(s.pnl).toBe(10000)
    expect(tvSymbolFor(h)).toBe('AAPL')
  })
  it('chart symbols for coins and BingX shares', () => {
    expect(tvSymbolFor({ symbol: 'btc', coinId: 'bitcoin' })).toBe('BINANCE:BTCUSDT')
    expect(tvSymbolFor({ symbol: 'USDT', coinId: 'tether' })).toBeNull()
    expect(
      tvSymbolFor({ symbol: 'AAPLX-USDT', coinId: 'stk:bingx:AAPLX-USDT', market: 'stock' }),
    ).toBe('BINGX:AAPLXUSDT')
  })
  it('exchange P&L only when "invested" is set', () => {
    const h: ExchangeHolding = {
      ...base,
      kind: 'exchange',
      exchange: 'bingx',
      value: 120000,
      parts: [],
      assets: [],
      positions: [],
      syncedAt: 0,
    }
    expect(computeExchange(h).pnl).toBeUndefined()
    const s = computeExchange({ ...h, invested: 100000 })
    expect(s.pnl).toBe(20000)
    expect(s.pnlPct).toBeCloseTo(0.2)
  })
})
