import { afterEach, describe, expect, it, vi } from 'vitest'
import { detectChain } from './chains'
import { units } from './net'
import { readBtc, readEvm, readSol, readTron } from './readers'

vi.mock('../security/secrets', () => ({ readSecret: async () => null }))

const json = (v: unknown, status = 200) =>
  new Response(JSON.stringify(v), { status, headers: { 'Content-Type': 'application/json' } })

function mockFetch(handler: (url: string, body?: unknown) => Response) {
  globalThis.fetch = vi.fn(async (u: string | URL | Request, init?: RequestInit) =>
    handler(String(u), init?.body ? JSON.parse(String(init.body)) : undefined),
  ) as unknown as typeof fetch
}
const orig = globalThis.fetch
afterEach(() => {
  globalThis.fetch = orig
})

describe('detectChain', () => {
  it('recognises the address kinds', () => {
    expect(detectChain('0x742d35Cc6634C0532925a3b844Bc454e4438f44e')).toBe('evm')
    expect(detectChain('TN3W4H6rK2ce4vX9YnFQHwKENnHjoxb3m9')).toBe('tron')
    expect(detectChain('bc1qar0srrr7xfkvy5l643lydnw9re59gtzzwf5mdq')).toBe('btc')
    expect(detectChain('1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa')).toBe('btc')
    expect(detectChain('3J98t1WpEZ73CNmQviecrnyiWrnqRhWNLy')).toBe('btc')
    expect(detectChain('9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM')).toBe('sol')
    expect(detectChain('UQBvW8Z5huBkMJYdnfAEM5JqTNkuWX3diqYENkWsIL0XggGG')).toBeNull()
    expect(detectChain('hello')).toBeNull()
  })
  it('converts raw amounts', () => {
    expect(units('1500000', 6)).toBe(1.5)
    expect(units('0xde0b6b3a7640000', 18)).toBe(1)
    expect(units(null, 18)).toBe(0)
  })
})

describe('readers', () => {
  it('EVM: explorer networks with prices, spam and dust left out, BNB via the node', async () => {
    mockFetch((url, body) => {
      if (url.includes('coingecko'))
        return json({ ethereum: { usd: 3000, usd_24h_change: 2 }, binancecoin: { usd: 600 } })
      if (url.includes('bsc-rpc'))
        return json(
          (body as { id: number }[]).map((c) => ({
            id: c.id,
            result: c.id === 0 ? '0x6f05b59d3b20000' : c.id === 1 ? '0x56bc75e2d63100000' : '0x0',
          })),
        )
      if (url.startsWith('https://eth.blockscout.com')) {
        if (url.endsWith('/token-balances'))
          return json([
            {
              value: '25000000',
              token: {
                symbol: 'USDC',
                decimals: '6',
                type: 'ERC-20',
                exchange_rate: '1',
                holders_count: '900000',
              },
            },
            {
              value: '1000000000000000000000',
              token: {
                symbol: 'SCAM',
                decimals: '18',
                type: 'ERC-20',
                exchange_rate: '5',
                holders_count: '3',
              },
            },
            {
              value: '1',
              token: { symbol: 'NFT', decimals: null, type: 'ERC-721', exchange_rate: null },
            },
          ])
        return json({ coin_balance: '500000000000000000', exchange_rate: '3000' })
      }
      // other explorers: a never-used address
      return json({ message: 'Not found' }, 404)
    })
    const r = await readEvm('0x742d35Cc6634C0532925a3b844Bc454e4438f44e')
    expect(r.failed).toEqual([])
    const names = r.assets.map((a) => `${a.asset}@${a.net}`)
    expect(names).toEqual(['ETH@Ethereum', 'BNB@BNB Chain', 'USDT@BNB Chain', 'USDC@Ethereum'])
    expect(r.assets[0].usd).toBe(1500)
    expect(r.assets[1].qty).toBeCloseTo(0.5)
    expect(r.parts.map((p) => p.type)).toEqual(['Ethereum', 'BNB Chain'])
  })

  it('EVM: a network that fails is listed, the others still count', async () => {
    mockFetch((url) => {
      if (url.includes('coingecko')) return json({ ethereum: { usd: 3000 } })
      if (url.startsWith('https://base.blockscout.com')) return json({}, 500)
      if (url.endsWith('/token-balances')) return json([])
      if (url.includes('blockscout')) return json({ coin_balance: '1000000000000000000' })
      return json([{ id: 0, result: '0x0' }])
    })
    const r = await readEvm('0x742d35Cc6634C0532925a3b844Bc454e4438f44e')
    expect(r.failed).toEqual(['Base'])
    expect(r.assets.length).toBeGreaterThan(0)
  })

  it('Tron: TRX and known tokens only', async () => {
    mockFetch((url) => {
      if (url.includes('coingecko')) return json({ tron: { usd: 0.25 } })
      return json({
        data: [
          {
            balance: 40_000_000,
            trc20: [
              { TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t: '120500000' },
              { TXJgMdjVX5dKiQaUi9QobwNxtSQaFqccvd: '999999999999' },
            ],
          },
        ],
      })
    })
    const r = await readTron('TN3W4H6rK2ce4vX9YnFQHwKENnHjoxb3m9')
    expect(r.assets.map((a) => [a.asset, a.qty])).toEqual([
      ['USDT', 120.5],
      ['TRX', 40],
    ])
  })

  it('Bitcoin: confirmed + pending', async () => {
    mockFetch((url) =>
      url.includes('coingecko')
        ? json({ bitcoin: { usd: 100000 } })
        : json({
            chain_stats: { funded_txo_sum: 150_000_000, spent_txo_sum: 50_000_000 },
            mempool_stats: { funded_txo_sum: 10_000_000, spent_txo_sum: 0 },
          }),
    )
    const r = await readBtc('bc1qar0srrr7xfkvy5l643lydnw9re59gtzzwf5mdq')
    expect(r.assets[0].qty).toBeCloseTo(1.1)
    expect(r.assets[0].usd).toBeCloseTo(110000)
  })

  it('Solana: SOL, USDC by its known mint, other tokens named and priced by Jupiter', async () => {
    const usdc = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v'
    const jup = 'JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN'
    mockFetch((url, body) => {
      if (url.includes('coingecko')) return json({ solana: { usd: 150 } })
      if (url.includes('/price/v3'))
        return json({ [jup]: { usdPrice: 0.5 }, [usdc]: { usdPrice: 1 } })
      if (url.includes('/tokens/v2/search')) return json([{ id: jup, symbol: 'JUP' }])
      const b = body as { method: string; params: [string, { programId?: string }] }
      if (b.method === 'getBalance') return json({ result: { value: 2_000_000_000 } })
      const acc = (mint: string, ui: number) => ({
        account: { data: { parsed: { info: { mint, tokenAmount: { uiAmount: ui } } } } },
      })
      return json({
        result: {
          value: b.params[1].programId?.startsWith('Tokenkeg')
            ? [acc(usdc, 10), acc(jup, 100)]
            : [],
        },
      })
    })
    const r = await readSol('9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM')
    expect(r.assets.map((a) => [a.asset, a.usd])).toEqual([
      ['SOL', 300],
      ['JUP', 50],
      ['USDC', 10],
    ])
  })
})
