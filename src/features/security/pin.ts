import type { PinHash } from '../../shared/db/settings'

/**
 * PIN is stored only as a PBKDF2-SHA-256 hash with a random salt (WebCrypto).
 * It protects against someone who picks up the phone, not against an attacker with full
 * access to the device: the data itself is not encrypted.
 */
const ITERATIONS = 210_000

const toB64 = (buf: ArrayBuffer | Uint8Array) =>
  btoa(
    String.fromCharCode(...new Uint8Array(buf instanceof Uint8Array ? buf : new Uint8Array(buf))),
  )
const fromB64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0))

async function derive(pin: string, salt: Uint8Array, iterations: number): Promise<string> {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(pin), 'PBKDF2', false, [
    'deriveBits',
  ])
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt: salt as BufferSource, iterations },
    key,
    256,
  )
  return toB64(bits)
}

export const isValidPin = (pin: string) => /^\d{4,6}$/.test(pin)

export async function hashPin(pin: string, iterations = ITERATIONS): Promise<PinHash> {
  const salt = crypto.getRandomValues(new Uint8Array(16))
  return {
    salt: toB64(salt),
    hash: await derive(pin, salt, iterations),
    iterations,
    length: pin.length,
  }
}

export async function verifyPin(pin: string, stored: PinHash): Promise<boolean> {
  const hash = await derive(pin, fromB64(stored.salt), stored.iterations)
  // constant-time-ish compare
  let diff = hash.length ^ stored.hash.length
  for (let i = 0; i < Math.min(hash.length, stored.hash.length); i++)
    diff |= hash.charCodeAt(i) ^ stored.hash.charCodeAt(i)
  return diff === 0
}
