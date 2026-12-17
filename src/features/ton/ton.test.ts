import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('../security/secrets', () => ({ readSecret: async () => 'test-key' }))
vi.mock('../../shared/db/db', () => ({ db: {} }))

import { isTonAddress, parseDiff, shortAddress } from './api'
import { readWallet } from './sync'

describe('addresses', () => {
  it('friendly and raw forms', () => {
    expect(isTonAddress('UQBvW8Z5huBkMJYdnfAEM5JqTNkuWX3diqYENkWsIL0XggGG')).toBe(true)
    expect(isTonAddress('EQCD39VS5jcptHL8vMjEXrzGaRcCVYto7HUn4bpAOg8xqB2N')).toBe(true)
    expect(isTonAddress('0:83dfd552e63729b472fcbcc8c45ebcc6691702558b68ec7527e1ba403a0f31a8')).toBe(
      true,
    )
    expect(isTonAddress('UQ123')).toBe(false)
    expect(isTonAddress('0x83dfd552e63729b472fcbcc8c45ebcc6691702558b68ec7527e1ba403a0f31a8')).toBe(
      false,
    )
    expect(shortAddress('UQBvW8Z5huBkMJYdnfAEM5JqTNkuWX3diqYENkWsIL0XggGG')).toBe('UQBv…ggGG')
  })
  it('24 h change strings', () => {
    expect(parseDiff('+9.53%')).toBe(9.53)
    expect(parseDiff('−38.12%')).toBe(-38.12)
    expect(parseDiff(undefined)).toBeUndefined()
  })
})

describe('reading a wallet', () => {
  afterEach(() => vi.unstubAllGlobals())
  it('TON + priced jettons in USD, spam and dust left out', async () => {
    const replies: Record<string, unknown> = {
      account: { balance: 12_500_000_000 },
      jettons: {
        balances: [
          {
            balance: '150000000',
            price: { prices: { USD: 1 }, diff_24h: { USD: '+0.01%' } },
            jetton: { symbol: 'USD₮', name: 'Tether USD', decimals: 6, verification: 'whitelist' },
          },
          {
            balance: '7770000000',
            price: { prices: { USD: 0 } },
            jetton: { symbol: 'AHM', name: 'AHM', decimals: 9, verification: 'none' },
          },
          {
            balance: '1000000000000',
            price: { prices: { USD: 5 } },
            wallet_address: { is_scam: true },
            jetton: { symbol: 'SCAM', name: 'x', decimals: 9 },
          },
        ],
      },
      rates: { rates: { TON: { prices: { USD: 2 }, diff_24h: { USD: '−1.5%' } } } },
    }
    const fetchMock = vi.fn(async (url: string, _init?: RequestInit) => {
      const key = url.includes('/jettons')
        ? 'jettons'
        : url.includes('/rates')
          ? 'rates'
          : 'account'
      return { ok: true, status: 200, json: async () => replies[key] } as Response
    })
    vi.stubGlobal('fetch', fetchMock)
    const w = await readWallet('UQBvW8Z5huBkMJYdnfAEM5JqTNkuWX3diqYENkWsIL0XggGG')
    // the most valuable first
    expect(w.assets.map((a) => a.asset)).toEqual(['USD₮', 'TON'])
    expect(w.assets[1]).toMatchObject({ qty: 12.5, usd: 25, price: 2, change24h: -1.5 })
    expect(w.assets[0]).toMatchObject({ qty: 150, usd: 150, change24h: 0.01 })
    expect(w.value).toBe(175_00)
    // the user's key goes in the header
    expect(fetchMock.mock.calls[0]![1]).toMatchObject({
      headers: { Authorization: 'Bearer test-key' },
    })
  })
})
