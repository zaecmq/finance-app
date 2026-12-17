import { readSecret } from '../security/secrets'

/**
 * TonAPI (tonapi.io, by the Tonkeeper team): balances of a TON wallet by its public address.
 * Read-only — no keys of the wallet are ever needed. Without an API key it allows one request
 * every 4 seconds, so requests are spaced out; with the user's own key there is no wait.
 */
export const TONAPI = 'https://tonapi.io/v2'
/** Tonkeeper blue */
export const TON_COLOR = '#0098EA'
const GAP_MS = 4200

export class TonError extends Error {
  kind: 'address' | 'network' | 'limit' | 'other'
  constructor(message: string, kind: TonError['kind']) {
    super(message)
    this.kind = kind
  }
}

/** a friendly address (UQ…/EQ…, 48 chars) or a raw one (0:hex) */
export function isTonAddress(s: string): boolean {
  const v = s.trim()
  return /^[UEk0][Qf][A-Za-z0-9_-]{46}$/.test(v) || /^-?[01]:[0-9a-fA-F]{64}$/.test(v)
}

/** short form for showing: UQAb…x7Kf */
export const shortAddress = (a: string) => (a.length > 12 ? `${a.slice(0, 4)}…${a.slice(-4)}` : a)

/** "+9.53%" / "−38.12%" → 9.53 / −38.12 */
export function parseDiff(v: unknown): number | undefined {
  if (typeof v !== 'string') return undefined
  const n = Number(v.replace('−', '-').replace('%', '').replace('+', '').trim())
  return Number.isFinite(n) ? n : undefined
}

let lastCall = 0
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

export async function tonGet<T>(path: string, attempt = 0): Promise<T> {
  const key = await readSecret('tonapi.key').catch(() => null)
  if (!key) {
    // the free limit: one request per 4 s, shared by every caller
    const wait = lastCall + GAP_MS - Date.now()
    lastCall = Math.max(Date.now(), lastCall + GAP_MS)
    if (wait > 0) await sleep(wait)
  }
  let r: Response
  try {
    r = await fetch(`${TONAPI}${path}`, key ? { headers: { Authorization: `Bearer ${key}` } } : {})
  } catch {
    throw new TonError('network', 'network')
  }
  if (r.status === 429) {
    if (attempt < 2) {
      await sleep(GAP_MS)
      return tonGet<T>(path, attempt + 1)
    }
    throw new TonError('rate limit', 'limit')
  }
  if (r.status === 400 || r.status === 404) throw new TonError(`HTTP ${r.status}`, 'address')
  if (!r.ok) throw new TonError(`HTTP ${r.status}`, 'other')
  return (await r.json()) as T
}
