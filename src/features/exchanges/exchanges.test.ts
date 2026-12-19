import { afterEach, describe, expect, it, vi } from 'vitest'
import { WORKER_CODE } from '../bingx/worker'
import { ExchangeError, hmacSha256B64, hmacSha256Hex, hmacSha512Hex, toBase64 } from './api'
import { readBinance, readOkx, readWhitebit, type Keys } from './readers'

const json = (v: unknown, status = 200) => new Response(JSON.stringify(v), { status })
const orig = globalThis.fetch
afterEach(() => {
  globalThis.fetch = orig
})
const calls: { url: string; init?: RequestInit }[] = []
function mockFetch(handler: (url: string, init?: RequestInit) => Response) {
  calls.length = 0
  globalThis.fetch = vi.fn(async (u: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: String(u), init })
    return handler(String(u), init)
  }) as unknown as typeof fetch
}
const keys: Keys = { proxy: 'https://w.example', key: 'K', secret: 'S', pass: 'P' }

describe('signatures (reference values)', () => {
  it('Binance: hex HMAC-SHA256 of the query (the example from the Binance docs)', async () => {
    expect(
      await hmacSha256Hex(
        'NhqPtmdSJYdKjVHjA7PZj4Mge3R5YNiP1e3UZjInClVN65XAbvqqM6A7H5fATj0j',
        'symbol=LTCBTC&side=BUY&type=LIMIT&timeInForce=GTC&quantity=1&price=0.1&recvWindow=5000&timestamp=1499827319559',
      ),
    ).toBe('c8db56825ae71d6d79447849e617115f4a920fa2acdcab2b053c4b2838bd6b71')
  })
  it('OKX: base64 HMAC-SHA256 of timestamp + method + path', async () => {
    expect(
      await hmacSha256B64('okxsecret', '2020-12-08T09:08:57.715ZGET/api/v5/account/balance'),
    ).toBe('PUSqhzGMBht3syaKFzYledT7TR6xzRKVRWdNfJU4JUw=')
  })
  it('WhiteBIT: base64 payload and hex HMAC-SHA512 of it', async () => {
    const p = toBase64('{"request":"/api/v4/main-account/balance","nonce":1594297865000}')
    expect(p).toBe(
      'eyJyZXF1ZXN0IjoiL2FwaS92NC9tYWluLWFjY291bnQvYmFsYW5jZSIsIm5vbmNlIjoxNTk0Mjk3ODY1MDAwfQ==',
    )
    expect(await hmacSha512Hex('wbsecret', p)).toBe(
      'cb9038c54b8cba8c1f70ce3945ce39c89ef9c0928741ea0d4f20550be8b47784dc1832cb13fccc0363b38cdab3a4b8ba68df079a06e6cc6635f595462151d1dc',
    )
  })
})

describe('OKX', () => {
  it('total by account, coins of trading and funding, positions', async () => {
    mockFetch((url) => {
      if (url.includes('asset-valuation'))
        return json({
          code: '0',
          data: [{ totalBal: '1500', details: { funding: '500', trading: '1000', earn: '0' } }],
        })
      if (url.includes('/account/balance'))
        return json({ code: '0', data: [{ details: [{ ccy: 'BTC', eq: '0.01', eqUsd: '1000' }] }] })
      if (url.includes('/asset/balances'))
        return json({ code: '0', data: [{ ccy: 'USDT', bal: '500' }] })
      if (url.includes('/positions'))
        return json({
          code: '0',
          data: [
            {
              instId: 'BTC-USDT-SWAP',
              posSide: 'net',
              pos: '-2',
              avgPx: '100000',
              upl: '-12.5',
              lever: '5',
              liqPx: '120000',
            },
          ],
        })
      return json({ code: '0', data: [{ instId: 'BTC-USDT', last: '100000' }] })
    })
    const r = await readOkx(keys)
    expect(r.parts).toEqual([
      { type: 'fund', usd: 500 },
      { type: 'trade', usd: 1000 },
    ])
    expect(r.assets.map((a) => [a.asset, a.where, a.usd])).toEqual([
      ['BTC', 'trade', 1000],
      ['USDT', 'fund', 500],
    ])
    expect(r.positions[0]).toMatchObject({ side: 'SHORT', qty: 2, pnl: -12.5, leverage: 5 })
    // signed through the worker with the OKX headers
    const first = calls[0]
    expect(first.url).toBe('https://w.example/okx/api/v5/asset/asset-valuation?ccy=USDT')
    const h = first.init?.headers as Record<string, string>
    expect(h['OK-ACCESS-KEY']).toBe('K')
    expect(h['OK-ACCESS-PASSPHRASE']).toBe('P')
    expect(h['OK-ACCESS-SIGN']).toMatch(/=$/)
  })
  it('a rejected key is a key error', async () => {
    mockFetch(() => json({ code: '50111', msg: 'Invalid OK-ACCESS-KEY', data: [] }))
    await expect(readOkx(keys)).rejects.toMatchObject({ kind: 'key' })
  })
  it('the old worker (BingX only) asks for an update', async () => {
    mockFetch(() => new Response('Not allowed', { status: 403 }))
    const e = await readOkx(keys).catch((x: unknown) => x)
    expect(e).toBeInstanceOf(ExchangeError)
    expect((e as ExchangeError).kind).toBe('old')
  })
})

describe('Binance', () => {
  it('wallet totals, spot + funding + earn coins, futures positions', async () => {
    mockFetch((url) => {
      if (url.includes('/wallet/balance'))
        return json([
          { activate: true, balance: '800', walletName: 'Spot' },
          { activate: true, balance: '200', walletName: 'Funding' },
          { activate: true, balance: '0', walletName: 'Earn' },
        ])
      if (url.includes('/api/v3/account'))
        return json({
          balances: [
            { asset: 'ETH', free: '0.2', locked: '0' },
            { asset: 'USDT', free: '200', locked: '0' },
          ],
        })
      if (url.includes('get-funding-asset'))
        return json([{ asset: 'USDC', free: '200', locked: '0', freeze: '0' }])
      if (url.includes('simple-earn')) return json({ rows: [] })
      if (url.includes('positionRisk'))
        return json([
          {
            symbol: 'ETHUSDT',
            positionSide: 'BOTH',
            positionAmt: '1',
            entryPrice: '3000',
            unRealizedProfit: '5',
            leverage: '10',
            liquidationPrice: '0',
          },
        ])
      return json([{ symbol: 'ETHUSDT', price: '3000' }])
    })
    const r = await readBinance(keys)
    expect(r.parts).toEqual([
      { type: 'spot', usd: 800 },
      { type: 'fund', usd: 200 },
    ])
    expect(r.assets.map((a) => [a.asset, a.where, a.usd])).toEqual([
      ['ETH', 'spot', 600],
      ['USDT', 'spot', 200],
      ['USDC', 'fund', 200],
    ])
    expect(r.positions[0]).toMatchObject({ symbol: 'ETHUSDT', side: 'LONG', liq: null })
    const wallet = calls.find((c) => c.url.includes('/wallet/balance'))!
    expect(wallet.url).toMatch(
      /^https:\/\/w\.example\/binance\/sapi\/v1\/asset\/wallet\/balance\?quoteAsset=USDT&recvWindow=10000&timestamp=\d+&signature=[0-9a-f]{64}$/,
    )
    expect(calls.find((c) => c.url.includes('positionRisk'))!.url).toContain('/binance-f/fapi/')
    expect(calls.find((c) => c.url.includes('get-funding-asset'))!.init?.method).toBe('POST')
  })
  it('a wrong key', async () => {
    mockFetch(() =>
      json({ code: -2015, msg: 'Invalid API-key, IP, or permissions for action.' }, 401),
    )
    await expect(readBinance(keys)).rejects.toMatchObject({ kind: 'key' })
  })
})

describe('WhiteBIT', () => {
  it('main, trade and collateral balances priced by the public ticker', async () => {
    mockFetch((url) => {
      if (url.includes('main-account'))
        return json({ USDT: { main_balance: '100' }, BTC: { main_balance: '0' } })
      if (url.includes('trade-account'))
        return json({ BTC: { available: '0.001', freeze: '0.001' } })
      if (url.includes('collateral-account')) return json({ USDT: '50' })
      return json({ BTC_USDT: { last_price: '100000' } })
    })
    const r = await readWhitebit(keys)
    expect(r.assets.map((a) => [a.asset, a.where, a.usd])).toEqual([
      ['BTC', 'trade', 200],
      ['USDT', 'main', 100],
      ['USDT', 'collateral', 50],
    ])
    expect(r.parts).toEqual([
      { type: 'trade', usd: 200 },
      { type: 'main', usd: 100 },
      { type: 'collateral', usd: 50 },
    ])
    const main = calls.find((c) => c.url.includes('main-account'))!
    const h = main.init?.headers as Record<string, string>
    expect(main.init?.method).toBe('POST')
    expect(atob(h['X-TXC-PAYLOAD'])).toBe(String(main.init?.body))
    expect(h['X-TXC-SIGNATURE']).toBe(await hmacSha512Hex('S', h['X-TXC-PAYLOAD']))
  })
})

describe('the worker code', () => {
  it('passes allowed reads to the right exchange and refuses the rest', async () => {
    const mod = (await import(
      /* @vite-ignore */ `data:text/javascript;base64,${btoa(unescape(encodeURIComponent(WORKER_CODE)))}`
    )) as { default: { fetch: (r: Request) => Promise<Response> } }
    const seen: string[] = []
    globalThis.fetch = vi.fn(async (u: string | URL | Request, init?: RequestInit) => {
      seen.push(`${init?.method} ${String(u)}`)
      return new Response('{}', { headers: { 'Content-Type': 'application/json' } })
    }) as unknown as typeof fetch
    const w = mod.default
    const origin = { Origin: 'https://zaecmq.github.io' }
    expect(await (await w.fetch(new Request('https://w.dev/'))).text()).toBe('ok v2')
    await w.fetch(new Request('https://w.dev/okx/api/v5/account/balance', { headers: origin }))
    await w.fetch(new Request('https://w.dev/binance/api/v3/account?x=1', { headers: origin }))
    await w.fetch(new Request('https://w.dev/binance-f/fapi/v2/positionRisk', { headers: origin }))
    await w.fetch(
      new Request('https://w.dev/whitebit/api/v4/main-account/balance', {
        method: 'POST',
        body: '{}',
        headers: origin,
      }),
    )
    await w.fetch(new Request('https://w.dev/openApi/spot/v1/account/balance'))
    expect(seen).toEqual([
      'GET https://www.okx.com/api/v5/account/balance',
      'GET https://api.binance.com/api/v3/account?x=1',
      'GET https://fapi.binance.com/fapi/v2/positionRisk',
      'POST https://whitebit.com/api/v4/main-account/balance',
      'GET https://open-api.bingx.com/openApi/spot/v1/account/balance',
    ])
    // trading and withdrawals are refused
    for (const req of [
      new Request('https://w.dev/whitebit/api/v4/order/new', { method: 'POST', body: '{}' }),
      new Request('https://w.dev/binance/api/v3/order', { method: 'POST', body: '' }),
      new Request('https://w.dev/elsewhere/x'),
    ])
      expect((await w.fetch(req)).status).toBe(403)
    expect(seen).toHaveLength(5)
  })
})
