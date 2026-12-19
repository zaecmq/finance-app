import type { SecretName } from '../security/secrets'

/** exchanges connected by a read-only API key through the user's Cloudflare worker */
export type ExchangeId = 'okx' | 'binance' | 'whitebit'
export const EXCHANGE_IDS: ExchangeId[] = ['okx', 'binance', 'whitebit']

export interface ExchangeMeta {
  name: string
  color: string
  /** where the user creates the key */
  keyUrl: string
  keyUrlLabel: string
  /** the secrets this exchange needs, in the order of the form */
  fields: { secret: SecretName; label: string; password?: boolean }[]
}

export const EXCHANGES: Record<ExchangeId, ExchangeMeta> = {
  okx: {
    name: 'OKX',
    color: '#E5E7EB',
    keyUrl: 'https://www.okx.com/account/my-api',
    keyUrlLabel: 'okx.com → API',
    fields: [
      { secret: 'okx.key', label: 'API Key' },
      { secret: 'okx.secret', label: 'Secret Key', password: true },
      { secret: 'okx.pass', label: 'Passphrase', password: true },
    ],
  },
  binance: {
    name: 'Binance',
    color: '#F0B90B',
    keyUrl: 'https://www.binance.com/en/my/settings/api-management',
    keyUrlLabel: 'binance.com → API Management',
    fields: [
      { secret: 'binance.key', label: 'API Key' },
      { secret: 'binance.secret', label: 'Secret Key', password: true },
    ],
  },
  whitebit: {
    name: 'WhiteBIT',
    color: '#5D5FEF',
    keyUrl: 'https://whitebit.com/settings/api',
    keyUrlLabel: 'whitebit.com → API',
    fields: [
      { secret: 'whitebit.key', label: 'API Key' },
      { secret: 'whitebit.secret', label: 'Secret Key', password: true },
    ],
  },
}

export const isExchangeId = (v: unknown): v is ExchangeId =>
  typeof v === 'string' && (EXCHANGE_IDS as string[]).includes(v)
