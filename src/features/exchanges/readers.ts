import type { ExchangeHolding } from '../savings/types'
import {
  ExchangeError,
  hmacSha256B64,
  hmacSha256Hex,
  hmacSha512Hex,
  num,
  send,
  STABLE,
  toBase64,
} from './api'

type Asset = ExchangeHolding['assets'][number]
type Position = ExchangeHolding['positions'][number]

/** what an exchange read gives: the total by account, coins and open positions */
export interface ExchangeRead {
  parts: { type: string; usd: number }[]
  assets: Asset[]
  positions: Position[]
}

export interface Keys {
  proxy: string
  key: string
  secret: string
  /** OKX only */
  pass?: string
}

/** coins → USD with a price map (stablecoins = 1); dust under a cent is dropped */
function priced(
  coins: { asset: string; qty: number; where: Asset['where'] }[],
  prices: Map<string, number>,
): Asset[] {
  return coins
    .filter((c) => c.qty > 0)
    .map((c) => {
      const p = STABLE.has(c.asset) ? 1 : prices.get(c.asset)
      return { ...c, usd: p !== undefined ? c.qty * p : null, price: p }
    })
    .filter((c) => c.usd === null || c.usd >= 0.01)
    .sort((a, b) => (b.usd ?? 0) - (a.usd ?? 0))
}

// ---------------- OKX ----------------

interface OkxEnvelope<T> {
  code: string
  msg?: string
  data: T
}

async function okx<T>(k: Keys, pathWithQuery: string, signed = true): Promise<T> {
  const headers: Record<string, string> = {}
  if (signed) {
    const ts = new Date().toISOString()
    headers['OK-ACCESS-KEY'] = k.key
    headers['OK-ACCESS-SIGN'] = await hmacSha256B64(k.secret, `${ts}GET${pathWithQuery}`)
    headers['OK-ACCESS-TIMESTAMP'] = ts
    headers['OK-ACCESS-PASSPHRASE'] = k.pass ?? ''
  }
  const { body } = await send(`${k.proxy}/okx${pathWithQuery}`, { headers })
  const b = body as OkxEnvelope<T>
  if (b.code !== '0') {
    // 50111 key · 50113 signature · 50105 passphrase · 50110 IP · 50119 key does not exist
    const keyish =
      /^501(0[0-9]|1[0-9])$/.test(b.code) || /key|sign|passphrase|ip/i.test(b.msg ?? '')
    throw new ExchangeError(`OKX ${b.code}: ${b.msg ?? ''}`, keyish ? 'key' : 'api')
  }
  return b.data
}

export async function readOkx(k: Keys): Promise<ExchangeRead> {
  const valuation = await okx<{ totalBal: string; details: Record<string, string> }[]>(
    k,
    '/api/v5/asset/asset-valuation?ccy=USDT',
  )
  const [trading, funding, positions, tickers] = await Promise.all([
    okx<{ details: { ccy: string; eq: string; eqUsd: string }[] }[]>(
      k,
      '/api/v5/account/balance',
    ).catch(() => null),
    okx<{ ccy: string; bal: string }[]>(k, '/api/v5/asset/balances').catch(() => null),
    okx<
      {
        instId: string
        posSide: string
        pos: string
        avgPx: string
        upl: string
        lever: string
        liqPx: string
      }[]
    >(k, '/api/v5/account/positions').catch(() => null),
    okx<{ instId: string; last: string }[]>(k, '/api/v5/market/tickers?instType=SPOT', false).catch(
      () => [],
    ),
  ])
  const prices = new Map<string, number>()
  for (const t of tickers) {
    const [base, quote] = t.instId.split('-')
    if (quote === 'USDT' && num(t.last) > 0) prices.set(base, num(t.last))
  }
  const assets = priced(
    [
      ...(trading?.[0]?.details ?? []).map((d) => ({
        asset: d.ccy,
        qty: num(d.eq),
        where: 'trade' as const,
      })),
      ...(funding ?? []).map((d) => ({ asset: d.ccy, qty: num(d.bal), where: 'fund' as const })),
    ],
    prices,
  )
  const PART: Record<string, string> = { funding: 'fund', trading: 'trade', earn: 'earn' }
  const parts = Object.entries(valuation[0]?.details ?? {})
    .map(([type, usd]) => ({ type: PART[type] ?? type, usd: num(usd) }))
    .filter((p) => p.usd > 0)
  return {
    parts,
    assets,
    positions: (positions ?? [])
      .filter((p) => num(p.pos) !== 0)
      .map((p) => ({
        symbol: p.instId,
        side: p.posSide === 'net' ? (num(p.pos) > 0 ? 'LONG' : 'SHORT') : p.posSide.toUpperCase(),
        qty: Math.abs(num(p.pos)),
        entry: num(p.avgPx),
        pnl: num(p.upl),
        leverage: num(p.lever),
        liq: p.liqPx ? num(p.liqPx) : null,
      })),
  }
}

// ---------------- Binance ----------------

async function binance<T>(
  k: Keys,
  path: string,
  opts: {
    signed?: boolean
    post?: boolean
    futures?: boolean
    params?: Record<string, string>
  } = {},
): Promise<T> {
  const { signed = true, post = false, futures = false, params = {} } = opts
  let q = new URLSearchParams(params).toString()
  const headers: Record<string, string> = {}
  if (signed) {
    q = `${q ? `${q}&` : ''}recvWindow=10000&timestamp=${Date.now()}`
    q += `&signature=${await hmacSha256Hex(k.secret, q)}`
    headers['X-MBX-APIKEY'] = k.key
  }
  const base = futures ? `${k.proxy}/binance-f` : `${k.proxy}/binance`
  const { status, body } = await send(`${base}${path}${q ? `?${q}` : ''}`, {
    method: post ? 'POST' : 'GET',
    headers,
  })
  if (status >= 400) {
    const b = body as { code?: number; msg?: string }
    // -2014/-2015 key, -1022 signature, -2008 key id
    const keyish = [-2014, -2015, -1022, -2008].includes(b.code ?? 0)
    throw new ExchangeError(`Binance ${b.code ?? status}: ${b.msg ?? ''}`, keyish ? 'key' : 'api')
  }
  return body as T
}

const BINANCE_PART: Record<string, string> = {
  Spot: 'spot',
  Funding: 'fund',
  'USDⓈ-M Futures': 'USDTMPerp',
  'COIN-M Futures': 'coinMPerp',
  Earn: 'earn',
  'Trading Bots': 'grid',
  'Copy Trading': 'copyTrading',
}

export async function readBinance(k: Keys): Promise<ExchangeRead> {
  const wallets = await binance<{ activate: boolean; balance: string; walletName: string }[]>(
    k,
    '/sapi/v1/asset/wallet/balance',
    { params: { quoteAsset: 'USDT' } },
  )
  const [spot, funding, earn, positions, tickers] = await Promise.all([
    binance<{ balances: { asset: string; free: string; locked: string }[] }>(k, '/api/v3/account', {
      params: { omitZeroBalances: 'true' },
    }).catch(() => null),
    binance<{ asset: string; free: string; locked: string; freeze: string }[]>(
      k,
      '/sapi/v1/asset/get-funding-asset',
      { post: true },
    ).catch(() => null),
    binance<{ rows: { asset: string; totalAmount: string }[] }>(
      k,
      '/sapi/v1/simple-earn/flexible/position',
      { params: { size: '100' } },
    ).catch(() => null),
    binance<
      {
        symbol: string
        positionSide: string
        positionAmt: string
        entryPrice: string
        unRealizedProfit: string
        leverage: string
        liquidationPrice: string
      }[]
    >(k, '/fapi/v2/positionRisk', { futures: true }).catch(() => null),
    binance<{ symbol: string; price: string }[]>(k, '/api/v3/ticker/price', {
      signed: false,
    }).catch(() => []),
  ])
  const prices = new Map<string, number>()
  for (const t of tickers)
    if (t.symbol.endsWith('USDT') && num(t.price) > 0)
      prices.set(t.symbol.slice(0, -4), num(t.price))
  const assets = priced(
    [
      ...(spot?.balances ?? []).map((b) => ({
        asset: b.asset.replace(/^LD/, ''),
        qty: num(b.free) + num(b.locked),
        where: 'spot' as const,
      })),
      ...(funding ?? []).map((b) => ({
        asset: b.asset,
        qty: num(b.free) + num(b.locked) + num(b.freeze),
        where: 'fund' as const,
      })),
      ...(earn?.rows ?? []).map((b) => ({
        asset: b.asset,
        qty: num(b.totalAmount),
        where: 'earn' as const,
      })),
    ],
    prices,
  )
  return {
    parts: wallets
      .map((w) => ({ type: BINANCE_PART[w.walletName] ?? w.walletName, usd: num(w.balance) }))
      .filter((p) => p.usd > 0),
    assets,
    positions: (positions ?? [])
      .filter((p) => num(p.positionAmt) !== 0)
      .map((p) => ({
        symbol: p.symbol,
        side:
          p.positionSide === 'BOTH' ? (num(p.positionAmt) > 0 ? 'LONG' : 'SHORT') : p.positionSide,
        qty: Math.abs(num(p.positionAmt)),
        entry: num(p.entryPrice),
        pnl: num(p.unRealizedProfit),
        leverage: num(p.leverage),
        liq: num(p.liquidationPrice) || null,
      })),
  }
}

// ---------------- WhiteBIT ----------------

let lastNonce = 0
async function whitebit<T>(k: Keys, path: string): Promise<T> {
  // the nonce must grow with every request
  lastNonce = Math.max(Date.now(), lastNonce + 1)
  const body = JSON.stringify({ request: path, nonce: lastNonce, nonceWindow: true })
  const payload = toBase64(body)
  const { status, body: res } = await send(`${k.proxy}/whitebit${path}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-TXC-APIKEY': k.key,
      'X-TXC-PAYLOAD': payload,
      'X-TXC-SIGNATURE': await hmacSha512Hex(k.secret, payload),
    },
    body,
  })
  if (status >= 400) {
    const b = res as { code?: number; message?: string }
    const keyish = status === 401 || /key|sign|auth|nonce|ip/i.test(b.message ?? '')
    throw new ExchangeError(
      `WhiteBIT ${b.code ?? status}: ${b.message ?? ''}`,
      keyish ? 'key' : 'api',
    )
  }
  return res as T
}

export async function readWhitebit(k: Keys): Promise<ExchangeRead> {
  const main = await whitebit<Record<string, { main_balance: string }>>(
    k,
    '/api/v4/main-account/balance',
  )
  const [trade, collateral, tickers] = await Promise.all([
    whitebit<Record<string, { available: string; freeze: string }>>(
      k,
      '/api/v4/trade-account/balance',
    ).catch(() => null),
    whitebit<Record<string, string>>(k, '/api/v4/collateral-account/balance').catch(() => null),
    send(`${k.proxy}/whitebit/api/v4/public/ticker`, {})
      .then((r) => r.body as Record<string, { last_price: string }>)
      .catch(() => ({}) as Record<string, { last_price: string }>),
  ])
  const prices = new Map<string, number>()
  for (const [pair, v] of Object.entries(tickers)) {
    const [base, quote] = pair.split('_')
    if (quote === 'USDT' && num(v.last_price) > 0) prices.set(base, num(v.last_price))
  }
  const assets = priced(
    [
      ...Object.entries(main).map(([asset, v]) => ({
        asset,
        qty: num(v.main_balance),
        where: 'main' as const,
      })),
      ...Object.entries(trade ?? {}).map(([asset, v]) => ({
        asset,
        qty: num(v.available) + num(v.freeze),
        where: 'trade' as const,
      })),
      ...Object.entries(collateral ?? {}).map(([asset, v]) => ({
        asset,
        qty: num(v),
        where: 'collateral' as const,
      })),
    ],
    prices,
  )
  const by = new Map<string, number>()
  for (const a of assets) by.set(a.where, (by.get(a.where) ?? 0) + (a.usd ?? 0))
  return {
    parts: [...by].map(([type, usd]) => ({ type, usd })).filter((p) => p.usd > 0),
    assets,
    positions: [],
  }
}
