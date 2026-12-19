import type { ExchangeHolding } from '../savings/types'
import { readSecret } from '../security/secrets'
import { EVM_NETS, SOL_TOKENS, STABLE, TRON_TOKENS, type ChainKind, type EvmNet } from './chains'
import { coinPrices, type Quote } from './prices'
import { getJson, rpc, units, WalletError } from './net'

export type Asset = ExchangeHolding['assets'][number]

export interface WalletRead {
  assets: Asset[]
  /** by network (an Ethereum-type address lives on several) */
  parts: { type: string; usd: number }[]
  /** networks that could not be read this time (the others still count) */
  failed: string[]
}

/** coins worth less than a cent are left out: wallets collect a lot of dust and spam */
const MIN_USD = 0.01
/** an explorer token with fewer holders than this is treated as spam */
const MIN_HOLDERS = 50

const asset = (
  name: string,
  qty: number,
  q: Quote | undefined,
  net?: string,
  stable = STABLE.has(name),
): Asset | null => {
  const price = q?.price ?? (stable ? 1 : 0)
  const usd = qty * price
  if (!(qty > 0) || !(usd >= MIN_USD)) return null
  return { asset: name, qty, usd, where: 'wallet', price, change24h: q?.change24h, net }
}

function finish(assets: (Asset | null)[], failed: string[] = []): WalletRead {
  const list = assets.filter((a): a is Asset => !!a).sort((a, b) => (b.usd ?? 0) - (a.usd ?? 0))
  const by = new Map<string, number>()
  for (const a of list) if (a.net) by.set(a.net, (by.get(a.net) ?? 0) + (a.usd ?? 0))
  const parts = [...by].map(([type, usd]) => ({ type, usd })).sort((a, b) => b.usd - a.usd)
  return { assets: list, parts, failed }
}

// ---------------- Ethereum-type (MetaMask, Trust, Rabby…) ----------------

interface BsAddress {
  coin_balance?: string | null
  exchange_rate?: string | null
}
interface BsToken {
  value: string
  token: {
    symbol?: string | null
    name?: string | null
    decimals?: string | null
    type?: string
    exchange_rate?: string | null
    holders_count?: string | null
    holders?: string | null
  }
}

async function readEvmNet(net: EvmNet, address: string, quotes: Record<string, Quote>) {
  const out: (Asset | null)[] = []
  if (net.blockscout) {
    const [acc, tokens] = await Promise.all([
      getJson<BsAddress>(`${net.blockscout}/api/v2/addresses/${address}`, { allow404: true }),
      getJson<BsToken[]>(`${net.blockscout}/api/v2/addresses/${address}/token-balances`, {
        allow404: true,
      }),
    ])
    const coinQ = acc?.exchange_rate
      ? { price: Number(acc.exchange_rate), change24h: quotes[net.coinGecko]?.change24h }
      : quotes[net.coinGecko]
    out.push(asset(net.coin, units(acc?.coin_balance, 18), coinQ, net.name))
    for (const b of tokens ?? []) {
      const tk = b.token
      if (tk.type !== 'ERC-20' || !tk.symbol) continue
      const holders = Number(tk.holders_count ?? tk.holders ?? 0)
      const rate = Number(tk.exchange_rate ?? 0)
      if (!(rate > 0) || holders < MIN_HOLDERS) continue
      out.push(
        asset(tk.symbol, units(b.value, Number(tk.decimals ?? 18)), { price: rate }, net.name),
      )
    }
  } else if (net.rpc) {
    const pad = address.slice(2).toLowerCase().padStart(64, '0')
    const calls = [
      { jsonrpc: '2.0', id: 0, method: 'eth_getBalance', params: [address, 'latest'] },
      ...(net.tokens ?? []).map((t, i) => ({
        jsonrpc: '2.0',
        id: i + 1,
        method: 'eth_call',
        params: [{ to: t.address, data: `0x70a08231${pad}` }, 'latest'],
      })),
    ]
    const res = await rpc<{ id: number; result?: string }[]>(net.rpc, calls)
    const byId = new Map(res.map((r) => [r.id, r.result]))
    out.push(asset(net.coin, units(byId.get(0), 18), quotes[net.coinGecko], net.name))
    ;(net.tokens ?? []).forEach((t, i) =>
      out.push(
        asset(
          t.symbol,
          units(byId.get(i + 1), t.decimals),
          t.coinGecko ? quotes[t.coinGecko] : undefined,
          net.name,
        ),
      ),
    )
  }
  return out
}

export async function readEvm(address: string): Promise<WalletRead> {
  const quotes = await coinPrices([
    ...EVM_NETS.map((n) => n.coinGecko),
    ...EVM_NETS.flatMap((n) => (n.tokens ?? []).map((t) => t.coinGecko ?? '')),
  ])
  const results = await Promise.allSettled(EVM_NETS.map((n) => readEvmNet(n, address, quotes)))
  const failed = EVM_NETS.filter((_, i) => results[i].status === 'rejected').map((n) => n.name)
  if (failed.length === EVM_NETS.length) {
    const first = results[0]
    throw first.status === 'rejected' ? first.reason : new WalletError('no answer', 'network')
  }
  return finish(
    results.flatMap((r) => (r.status === 'fulfilled' ? r.value : [])),
    failed,
  )
}

// ---------------- Tron ----------------

interface TronAccount {
  data?: { balance?: number; trc20?: Record<string, string>[] }[]
}

export async function readTron(address: string): Promise<WalletRead> {
  const key = await readSecret('trongrid.key').catch(() => null)
  const [acc, quotes] = await Promise.all([
    getJson<TronAccount>(`https://api.trongrid.io/v1/accounts/${address}`, {
      headers: key ? { 'TRON-PRO-API-KEY': key } : undefined,
    }),
    coinPrices(['tron']),
  ])
  const a = acc?.data?.[0]
  const out: (Asset | null)[] = [asset('TRX', (a?.balance ?? 0) / 1e6, quotes.tron, 'Tron')]
  for (const entry of a?.trc20 ?? [])
    for (const [contract, raw] of Object.entries(entry)) {
      const tk = TRON_TOKENS[contract]
      if (tk) out.push(asset(tk.symbol, units(raw, tk.decimals), undefined, 'Tron'))
    }
  return finish(out)
}

// ---------------- Bitcoin ----------------

interface BtcStats {
  funded_txo_sum: number
  spent_txo_sum: number
}

export async function readBtc(address: string): Promise<WalletRead> {
  const read = (base: string) =>
    getJson<{ chain_stats: BtcStats; mempool_stats: BtcStats }>(`${base}/address/${address}`)
  const [info, quotes] = await Promise.all([
    read('https://mempool.space/api').catch(() => read('https://blockstream.info/api')),
    coinPrices(['bitcoin']),
  ])
  const sats = (s?: BtcStats) => (s ? s.funded_txo_sum - s.spent_txo_sum : 0)
  const btc = (sats(info?.chain_stats) + sats(info?.mempool_stats)) / 1e8
  return finish([asset('BTC', btc, quotes.bitcoin, 'Bitcoin')])
}

// ---------------- Solana ----------------

const SOL_RPC = ['https://solana-rpc.publicnode.com', 'https://api.mainnet-beta.solana.com']
const TOKEN_PROGRAMS = [
  'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA',
  'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb',
]
interface SolTokenAccount {
  account: {
    data: { parsed: { info: { mint: string; tokenAmount: { uiAmount: number | null } } } }
  }
}

async function solRpc<T>(body: unknown): Promise<T> {
  let last: unknown
  for (const url of SOL_RPC) {
    try {
      const r = await rpc<{ result?: T; error?: { message?: string } }>(url, body)
      if (r.error) throw new WalletError(r.error.message ?? 'rpc error', 'address')
      return r.result as T
    } catch (e) {
      last = e
    }
  }
  throw last
}

export async function readSol(address: string): Promise<WalletRead> {
  const [bal, ...tokenLists] = await Promise.all([
    solRpc<{ value: number }>({ jsonrpc: '2.0', id: 1, method: 'getBalance', params: [address] }),
    ...TOKEN_PROGRAMS.map((programId) =>
      solRpc<{ value: SolTokenAccount[] }>({
        jsonrpc: '2.0',
        id: 1,
        method: 'getTokenAccountsByOwner',
        params: [address, { programId }, { encoding: 'jsonParsed' }],
      }).catch(() => ({ value: [] as SolTokenAccount[] })),
    ),
  ])
  const held = new Map<string, number>()
  for (const list of tokenLists)
    for (const t of list.value) {
      const { mint, tokenAmount } = t.account.data.parsed.info
      if (tokenAmount.uiAmount) held.set(mint, (held.get(mint) ?? 0) + tokenAmount.uiAmount)
    }
  // names and prices of the tokens (Jupiter); SOL from CoinGecko
  const mints = [...held.keys()].slice(0, 50)
  const [quotes, jup, names] = await Promise.all([
    coinPrices(['solana']),
    mints.length
      ? getJson<Record<string, { usdPrice?: number; priceChange24h?: number }>>(
          `https://lite-api.jup.ag/price/v3?ids=${mints.join(',')}`,
        ).catch(() => null)
      : null,
    mints.some((m) => !SOL_TOKENS[m])
      ? getJson<{ id: string; symbol: string }[]>(
          `https://lite-api.jup.ag/tokens/v2/search?query=${mints.filter((m) => !SOL_TOKENS[m]).join(',')}`,
        ).catch(() => null)
      : null,
  ])
  const symbol = new Map((names ?? []).map((n) => [n.id, n.symbol]))
  const out: (Asset | null)[] = [asset('SOL', bal.value / 1e9, quotes.solana, 'Solana')]
  for (const [mint, qty] of held) {
    const name = SOL_TOKENS[mint] ?? symbol.get(mint)
    if (!name) continue
    const p = jup?.[mint]
    out.push(
      asset(
        name,
        qty,
        p?.usdPrice ? { price: p.usdPrice, change24h: p.priceChange24h } : undefined,
        'Solana',
        !!SOL_TOKENS[mint],
      ),
    )
  }
  return finish(out)
}

export function readWallet(kind: ChainKind, address: string): Promise<WalletRead> {
  switch (kind) {
    case 'evm':
      return readEvm(address)
    case 'tron':
      return readTron(address)
    case 'btc':
      return readBtc(address)
    case 'sol':
      return readSol(address)
  }
}
