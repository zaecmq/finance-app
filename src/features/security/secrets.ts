import { getSetting, setSetting, type SecretBox } from '../../shared/db/settings'

/**
 * Secrets (Monobank token, API keys later).
 * With a PIN they are encrypted (AES-GCM, key from the PIN via PBKDF2), so a copy of the
 * database or a backup file does not reveal them. Without a PIN they are kept as is.
 * Honest limit: this protects against casual access, not against someone with full control
 * of an unlocked device.
 */
export type SecretName =
  | 'mono.token'
  | 'ai.gemini'
  | 'bingx.key'
  | 'bingx.secret'
  | 'finnhub.key'
  | 'tonapi.key'
  | 'trongrid.key'
  | 'okx.key'
  | 'okx.secret'
  | 'okx.pass'
  | 'binance.key'
  | 'binance.secret'
  | 'whitebit.key'
  | 'whitebit.secret'

const ITERATIONS = 150_000
let sessionPin: string | null = null
const keyCache = new Map<string, CryptoKey>()

const toB64 = (buf: ArrayBuffer | Uint8Array) =>
  btoa(
    String.fromCharCode(...new Uint8Array(buf instanceof Uint8Array ? buf : new Uint8Array(buf))),
  )
const fromB64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0))

/** the PIN of this session (null when locked or no PIN) — used to set up the fingerprint login */
export const getSessionPin = () => sessionPin

/** Called after the right PIN was entered (unlock, PIN change). Kept only in memory. */
export function setSessionPin(pin: string | null) {
  sessionPin = pin
  keyCache.clear()
}

async function keyFor(pin: string, salt: string): Promise<CryptoKey> {
  const cached = keyCache.get(salt)
  if (cached) return cached
  const base = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(pin),
    'PBKDF2',
    false,
    ['deriveKey'],
  )
  const key = await crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      hash: 'SHA-256',
      salt: fromB64(salt) as BufferSource,
      iterations: ITERATIONS,
    },
    base,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  )
  keyCache.set(salt, key)
  return key
}

async function seal(value: string, pin: string | null): Promise<SecretBox> {
  if (!pin) return { enc: false, value }
  const salt = toB64(crypto.getRandomValues(new Uint8Array(16)))
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const key = await keyFor(pin, salt)
  const data = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: iv as BufferSource },
    key,
    new TextEncoder().encode(value),
  )
  return { enc: true, salt, iv: toB64(iv), data: toB64(data) }
}

async function open(box: SecretBox, pin: string | null): Promise<string | null> {
  if (!box.enc) return box.value
  if (!pin) return null
  try {
    const key = await keyFor(pin, box.salt)
    const plain = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: fromB64(box.iv) as BufferSource },
      key,
      fromB64(box.data) as BufferSource,
    )
    return new TextDecoder().decode(plain)
  } catch {
    return null
  }
}

export async function saveSecret(name: SecretName, value: string | null): Promise<void> {
  const all = { ...(await getSetting('secrets')) }
  if (value === null) delete all[name]
  else all[name] = await seal(value, (await getSetting('security.pin')) ? sessionPin : null)
  await setSetting('secrets', all)
}

/** null when missing, or when it is encrypted and the app has not been unlocked yet. */
export async function readSecret(name: SecretName): Promise<string | null> {
  const box = (await getSetting('secrets'))[name]
  return box ? open(box, sessionPin) : null
}

/**
 * PIN turned on / changed / turned off: re-encrypt every secret for the new PIN.
 * Call before saving the new PIN hash, while the old PIN is the session PIN.
 */
export async function rekeySecrets(newPin: string | null): Promise<void> {
  const all = await getSetting('secrets')
  const next: Record<string, SecretBox> = {}
  for (const [name, box] of Object.entries(all)) {
    const plain = await open(box, sessionPin)
    if (plain !== null) next[name] = await seal(plain, newPin)
  }
  setSessionPin(newPin)
  await setSetting('secrets', next)
}

/** is something saved under this name (maybe still locked by the PIN)? */
export async function hasSecret(name: SecretName): Promise<boolean> {
  return !!(await getSetting('secrets'))[name]
}
