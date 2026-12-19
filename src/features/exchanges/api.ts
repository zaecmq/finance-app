import { getSetting } from '../../shared/db/settings'
import { normalizeProxy } from '../bingx/api'

/**
 * Signing and requests for OKX, Binance and WhiteBIT. Everything is signed on the phone; the
 * user's worker only passes the request on (it never sees the secret keys).
 */
export class ExchangeError extends Error {
  /** setup: proxy/keys missing · proxy: the worker is not reachable · key: the exchange
   *  rejected the key · api: another answer · old: the worker runs the first version of the
   *  code (BingX only) and must be updated · region: the exchange refuses this location */
  readonly kind: 'setup' | 'proxy' | 'key' | 'api' | 'old' | 'region'
  constructor(message: string, kind: ExchangeError['kind']) {
    super(message)
    this.kind = kind
  }
}

const enc = (s: string) => new TextEncoder().encode(s)

async function hmac(hash: 'SHA-256' | 'SHA-512', secret: string, text: string) {
  const key = await crypto.subtle.importKey('raw', enc(secret), { name: 'HMAC', hash }, false, [
    'sign',
  ])
  return new Uint8Array(await crypto.subtle.sign('HMAC', key, enc(text)))
}
const hex = (b: Uint8Array) => [...b].map((x) => x.toString(16).padStart(2, '0')).join('')
const b64 = (b: Uint8Array) => btoa(String.fromCharCode(...b))

export const hmacSha256Hex = async (secret: string, text: string) =>
  hex(await hmac('SHA-256', secret, text))
export const hmacSha256B64 = async (secret: string, text: string) =>
  b64(await hmac('SHA-256', secret, text))
export const hmacSha512Hex = async (secret: string, text: string) =>
  hex(await hmac('SHA-512', secret, text))
export const toBase64 = (s: string) => b64(enc(s))

/** the worker's version: 1 = BingX only, 2 = every exchange; 0 = not reachable */
export async function workerVersion(proxy: string): Promise<number> {
  try {
    const r = await fetch(`${normalizeProxy(proxy)}/`, { cache: 'no-store' })
    const text = (await r.text()).trim()
    if (!r.ok || !text.startsWith('ok')) return 0
    const m = text.match(/v(\d+)/)
    return m ? Number(m[1]) : 1
  } catch {
    return 0
  }
}

export async function proxyUrl(): Promise<string> {
  const p = await getSetting('bingx.proxy')
  if (!p) throw new ExchangeError('no proxy', 'setup')
  return normalizeProxy(p)
}

/** one request through the worker; the body is parsed as JSON whatever the status */
export async function send(
  url: string,
  init: RequestInit,
): Promise<{ status: number; body: unknown }> {
  let res: Response
  try {
    res = await fetch(url, { ...init, cache: 'no-store' })
  } catch (e) {
    throw new ExchangeError(`proxy: ${e instanceof Error ? e.message : String(e)}`, 'proxy')
  }
  const text = await res.text()
  if (res.status === 403 && text.trim() === 'Not allowed')
    // the old worker (BingX only) does not know this route
    throw new ExchangeError('old worker', 'old')
  if (res.status === 451) throw new ExchangeError('restricted location', 'region')
  try {
    return { status: res.status, body: JSON.parse(text) }
  } catch {
    throw new ExchangeError(`HTTP ${res.status}: ${text.slice(0, 160)}`, res.ok ? 'api' : 'proxy')
  }
}

export const num = (v: unknown) => {
  const n = Number(v)
  return Number.isFinite(n) ? n : 0
}

export const STABLE = new Set(['USDT', 'USDC', 'FDUSD', 'BUSD', 'USD', 'DAI', 'TUSD', 'USDE'])
