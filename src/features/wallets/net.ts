/** One small fetch helper for the wallet readers, with errors the page can explain. */
export class WalletError extends Error {
  kind: 'address' | 'network' | 'limit' | 'other'
  constructor(message: string, kind: WalletError['kind']) {
    super(message)
    this.kind = kind
  }
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

export async function getJson<T>(
  url: string,
  init?: RequestInit & { allow404?: boolean },
  attempt = 0,
): Promise<T | null> {
  let r: Response
  const ctl = new AbortController()
  const timer = setTimeout(() => ctl.abort(), 15_000)
  try {
    r = await fetch(url, { ...init, signal: ctl.signal })
  } catch {
    throw new WalletError(`network: ${new URL(url).host}`, 'network')
  } finally {
    clearTimeout(timer)
  }
  if (r.status === 429 || r.status === 503) {
    if (attempt < 2) {
      await sleep(1500 * (attempt + 1))
      return getJson<T>(url, init, attempt + 1)
    }
    throw new WalletError(`HTTP ${r.status}: ${new URL(url).host}`, 'limit')
  }
  if (r.status === 404 && init?.allow404) return null
  if (r.status === 400 || r.status === 404 || r.status === 422)
    throw new WalletError(`HTTP ${r.status}: ${new URL(url).host}`, 'address')
  if (!r.ok) throw new WalletError(`HTTP ${r.status}: ${new URL(url).host}`, 'other')
  return (await r.json()) as T
}

/** JSON-RPC (one call or a batch) */
export async function rpc<T>(url: string, body: unknown): Promise<T> {
  const res = await getJson<T>(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  if (res === null) throw new WalletError('empty answer', 'other')
  return res
}

/** "123456789" with 6 decimals → 123.456789 (big numbers stay precise enough for money) */
export function units(raw: string | number | null | undefined, decimals: number): number {
  if (raw === null || raw === undefined || raw === '') return 0
  const s = String(raw).replace(/^0x/, '')
  const big = String(raw).startsWith('0x') ? BigInt(`0x${s || '0'}`) : BigInt(s.split('.')[0])
  const d = BigInt(10) ** BigInt(decimals)
  return Number(big / d) + Number(big % d) / Number(d)
}
