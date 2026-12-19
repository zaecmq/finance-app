/**
 * Wallets read by their public address (19.12): MetaMask and other Ethereum-type wallets
 * (several networks at once), Tron, Bitcoin, Solana. Only public data — no keys or seed
 * phrases are ever asked for. (TON wallets have their own page: features/ton.)
 */
export type ChainKind = 'evm' | 'tron' | 'btc' | 'sol'

export const CHAIN_META: Record<ChainKind, { label: string; color: string; hint: string }> = {
  evm: { label: 'MetaMask', color: '#F6851B', hint: 'Ethereum, BNB, Arbitrum, Base…' },
  tron: { label: 'Tron', color: '#EF0027', hint: 'TRX, USDT TRC-20' },
  btc: { label: 'Bitcoin', color: '#F7931A', hint: 'BTC' },
  sol: { label: 'Solana', color: '#9945FF', hint: 'SOL, USDC, USDT…' },
}

const B58 = '[1-9A-HJ-NP-Za-km-z]'

/** which kind of wallet an address belongs to (null: not recognised) */
export function detectChain(raw: string): ChainKind | null {
  const a = raw.trim()
  if (/^0x[0-9a-fA-F]{40}$/.test(a)) return 'evm'
  if (new RegExp(`^T${B58}{33}$`).test(a)) return 'tron'
  if (/^(bc1|BC1)[02-9ac-hj-np-zAC-HJ-NP-Z]{25,87}$/.test(a)) return 'btc'
  if (new RegExp(`^[13]${B58}{25,34}$`).test(a)) return 'btc'
  if (new RegExp(`^${B58}{32,44}$`).test(a)) return 'sol'
  return null
}

/** the Ethereum-type networks that are checked for one 0x… address */
export interface EvmNet {
  id: string
  name: string
  /** the network's own coin */
  coin: string
  /** CoinGecko id of the coin (price when the explorer has none) */
  coinGecko: string
  /** a free Blockscout explorer: finds every token with its price */
  blockscout?: string
  /** a public node (networks without a free explorer): the coin + a few known tokens */
  rpc?: string
  tokens?: { symbol: string; address: string; decimals: number; coinGecko?: string }[]
}

export const EVM_NETS: EvmNet[] = [
  {
    id: 'eth',
    name: 'Ethereum',
    coin: 'ETH',
    coinGecko: 'ethereum',
    blockscout: 'https://eth.blockscout.com',
  },
  {
    id: 'bsc',
    name: 'BNB Chain',
    coin: 'BNB',
    coinGecko: 'binancecoin',
    rpc: 'https://bsc-rpc.publicnode.com',
    tokens: [
      { symbol: 'USDT', address: '0x55d398326f99059fF775485246999027B3197955', decimals: 18 },
      { symbol: 'USDC', address: '0x8AC76a51cc950d9822D68b83fE1Ad97B32Cd580d', decimals: 18 },
      { symbol: 'FDUSD', address: '0xc5f0f7b66764F6ec8C8Dff7BA683102295E16409', decimals: 18 },
      {
        symbol: 'ETH',
        address: '0x2170Ed0880ac9A755fd29B2688956BD959F933F8',
        decimals: 18,
        coinGecko: 'ethereum',
      },
    ],
  },
  {
    id: 'arb',
    name: 'Arbitrum',
    coin: 'ETH',
    coinGecko: 'ethereum',
    blockscout: 'https://arbitrum.blockscout.com',
  },
  {
    id: 'base',
    name: 'Base',
    coin: 'ETH',
    coinGecko: 'ethereum',
    blockscout: 'https://base.blockscout.com',
  },
  {
    id: 'op',
    name: 'Optimism',
    coin: 'ETH',
    coinGecko: 'ethereum',
    blockscout: 'https://optimism.blockscout.com',
  },
  {
    id: 'pol',
    name: 'Polygon',
    coin: 'POL',
    coinGecko: 'polygon-ecosystem-token',
    blockscout: 'https://polygon.blockscout.com',
  },
]

/** known TRC-20 tokens (others on a Tron wallet are almost always spam) */
export const TRON_TOKENS: Record<string, { symbol: string; decimals: number }> = {
  TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t: { symbol: 'USDT', decimals: 6 },
  TEkxiTehnzSmSe2XqrBj4w32RUN966rdz8: { symbol: 'USDC', decimals: 6 },
  TPYmHEhy5n8TCEfYGqW2rPxsghSfzghPDn: { symbol: 'USDD', decimals: 18 },
}

/** Solana token mints with a fixed name; others get their name and price from Jupiter */
export const SOL_TOKENS: Record<string, string> = {
  EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v: 'USDC',
  Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB: 'USDT',
}

/** coins pegged to the dollar: price 1 when no source answers */
export const STABLE = new Set(['USDT', 'USDC', 'FDUSD', 'USDD', 'DAI', 'USDE', 'PYUSD'])
