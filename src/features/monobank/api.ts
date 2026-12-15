/**
 * Monobank personal API (https://api.monobank.ua/docs/).
 * Personal token = for your own use only. A service for other people needs the corporate API.
 * Limit: 1 request per 60 seconds; a statement covers at most 31 days + 1 hour and 500 items.
 */
const BASE = 'https://api.monobank.ua'

export const REQUEST_GAP_MS = 61_000
export const MAX_WINDOW_MS = 31 * 86_400_000

const NUMERIC: Record<number, string> = {
  980: 'UAH',
  840: 'USD',
  978: 'EUR',
  985: 'PLN',
  826: 'GBP',
  756: 'CHF',
  203: 'CZK',
  124: 'CAD',
  392: 'JPY',
  949: 'TRY',
}
export const currencyOf = (code: number) => NUMERIC[code] ?? String(code)

export interface MonoAccount {
  id: string
  sendId?: string
  balance: number
  creditLimit: number
  type: string
  currencyCode: number
  cashbackType?: string
  maskedPan?: string[]
  iban?: string
}

export interface MonoJar {
  id: string
  sendId?: string
  title: string
  description?: string
  currencyCode: number
  balance: number
  goal?: number
}

export interface MonoClientInfo {
  clientId?: string
  name: string
  accounts: MonoAccount[]
  jars?: MonoJar[]
}

export interface MonoStatementItem {
  id: string
  /** seconds */
  time: number
  description: string
  mcc: number
  originalMcc?: number
  hold?: boolean
  /** account currency, minor units, negative = money out */
  amount: number
  /** operation currency */
  operationAmount: number
  currencyCode: number
  commissionRate?: number
  cashbackAmount?: number
  /** account balance after the operation (with the credit limit) */
  balance: number
  comment?: string
  counterName?: string
}

export class MonoError extends Error {
  readonly kind: 'token' | 'limit' | 'network' | 'other'
  constructor(message: string, kind: MonoError['kind']) {
    super(message)
    this.kind = kind
  }
}

async function call<T>(token: string, path: string): Promise<T> {
  let res: Response
  try {
    res = await fetch(BASE + path, { headers: { 'X-Token': token }, cache: 'no-store' })
  } catch {
    throw new MonoError('network', 'network')
  }
  if (res.status === 429) throw new MonoError('Too many requests', 'limit')
  if (res.status === 401 || res.status === 403) {
    const body = await res.text().catch(() => '')
    throw new MonoError(body || 'token', 'token')
  }
  if (!res.ok) throw new MonoError(`HTTP ${res.status}`, 'other')
  return (await res.json()) as T
}

export const fetchClientInfo = (token: string) =>
  call<MonoClientInfo>(token, '/personal/client-info')

/** from / to in ms; the API takes seconds */
export const fetchStatement = (token: string, account: string, from: number, to: number) =>
  call<MonoStatementItem[]>(
    token,
    `/personal/statement/${account}/${Math.floor(from / 1000)}/${Math.floor(to / 1000)}`,
  )
