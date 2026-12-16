import { getSetting } from '../../shared/db/settings'
import { readSecret } from '../security/secrets'

/**
 * BingX REST API through the user's own proxy (see worker.ts).
 * Signing: params sorted by name → "k=v&k=v" → HMAC-SHA256 with the secret → hex.
 */
export class BingxError extends Error {
  /** setup: proxy/keys missing; proxy: the worker is not reachable; key: BingX rejected the key */
  readonly kind: 'setup' | 'proxy' | 'key' | 'api'
  constructor(message: string, kind: BingxError['kind']) {
    super(message)
    this.kind = kind
  }
}

export async function hmacHex(secret: string, text: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  )
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(text))
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

export function paramString(params: Record<string, string | number>): string {
  return Object.keys(params)
    .sort()
    .map((k) => `${k}=${params[k]}`)
    .join('&')
}

export const normalizeProxy = (url: string) => {
  let u = url.trim().replace(/\/+$/, '')
  if (u && !/^https?:\/\//i.test(u)) u = `https://${u}`
  return u
}

interface Envelope<T> {
  code: number
  msg?: string
  data: T
}

async function get<T>(
  proxy: string,
  path: string,
  query: string,
  headers?: Record<string, string>,
): Promise<T> {
  let res: Response
  try {
    res = await fetch(`${proxy}${path}${query ? `?${query}` : ''}`, { headers, cache: 'no-store' })
  } catch (e) {
    throw new BingxError(`proxy: ${e instanceof Error ? e.message : String(e)}`, 'proxy')
  }
  const text = await res.text()
  let body: Envelope<T>
  try {
    body = JSON.parse(text) as Envelope<T>
  } catch {
    throw new BingxError(`HTTP ${res.status}: ${text.slice(0, 160)}`, res.ok ? 'api' : 'proxy')
  }
  if (body.code !== 0) {
    // 100001 signature, 100413/100419 key / IP problems
    const keyish = /sign|apikey|api key|permission|ip/i.test(body.msg ?? '')
    throw new BingxError(`BingX ${body.code}: ${body.msg ?? ''}`, keyish ? 'key' : 'api')
  }
  return body.data
}

export async function bingxConfig() {
  const proxy = await getSetting('bingx.proxy')
  const [key, secret] = await Promise.all([readSecret('bingx.key'), readSecret('bingx.secret')])
  return { proxy: proxy ? normalizeProxy(proxy) : null, key, secret }
}

/** public market data (prices) — only the proxy is needed */
export async function bingxPublic<T>(
  path: string,
  params: Record<string, string | number> = {},
): Promise<T> {
  const { proxy } = await bingxConfig()
  if (!proxy) throw new BingxError('no proxy', 'setup')
  return get<T>(proxy, path, paramString(params))
}

/** account data — signed with the secret key on the phone */
export async function bingxSigned<T>(
  path: string,
  params: Record<string, string | number> = {},
  cfg?: { proxy: string | null; key: string | null; secret: string | null },
): Promise<T> {
  const { proxy, key, secret } = cfg ?? (await bingxConfig())
  if (!proxy || !key || !secret) throw new BingxError('not set up', 'setup')
  const q = paramString({ ...params, recvWindow: 5000, timestamp: Date.now() })
  const signature = await hmacHex(secret, q)
  return get<T>(proxy, path, `${q}&signature=${signature}`, { 'X-BX-APIKEY': key })
}
