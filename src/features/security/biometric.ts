import { getSetting, setSetting, type BioBox } from '../../shared/db/settings'

/**
 * Fingerprint / Face ID login through a passkey with the PRF extension.
 * After the biometric check the phone returns a secret (the same every time for this passkey),
 * which encrypts the PIN. So the fingerprint gives the app the PIN, and with it the keys
 * (Monobank, BingX, AI) open exactly as after typing it. Nothing leaves the device.
 * Works where the passkey provider supports PRF: Chrome on Android (Google Password Manager),
 * iPhone with iOS 18.4+ (iCloud Keychain), Windows 11 with recent updates. Not Windows 10.
 */
export class BioError extends Error {
  /** noprf: this device cannot; cancelled: the user closed the prompt; failed: anything else */
  readonly kind: 'noprf' | 'cancelled' | 'failed'
  constructor(message: string, kind: BioError['kind']) {
    super(message)
    this.kind = kind
  }
}

const b64 = (buf: ArrayBuffer | Uint8Array) =>
  btoa(
    String.fromCharCode(...new Uint8Array(buf instanceof Uint8Array ? buf : new Uint8Array(buf))),
  )
const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0))
const random = (n: number) => crypto.getRandomValues(new Uint8Array(n))

type PrfResults = { prf?: { enabled?: boolean; results?: { first?: ArrayBuffer } } }

/** does this browser + device have a fingerprint / face sensor usable from a web page? */
export async function bioAvailable(): Promise<boolean> {
  try {
    if (!window.PublicKeyCredential || !window.isSecureContext) return false
    const caps = await (
      PublicKeyCredential as unknown as {
        getClientCapabilities?: () => Promise<Record<string, boolean>>
      }
    ).getClientCapabilities?.()
    if (caps && caps['extension:prf'] === false) return false
    return await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable()
  } catch {
    return false
  }
}

const toBioError = (e: unknown): BioError => {
  if (e instanceof BioError) return e
  const name = e instanceof DOMException ? e.name : ''
  if (name === 'NotAllowedError' || name === 'AbortError')
    return new BioError(String(e), 'cancelled')
  return new BioError(e instanceof Error ? e.message : String(e), 'failed')
}

async function keyFromPrf(secret: ArrayBuffer): Promise<CryptoKey> {
  return crypto.subtle.importKey('raw', secret, 'AES-GCM', false, ['encrypt', 'decrypt'])
}

/** biometric check → the PRF secret for this passkey */
async function prfSecret(credId: Uint8Array, salt: Uint8Array): Promise<ArrayBuffer> {
  const cred = (await navigator.credentials.get({
    publicKey: {
      challenge: random(32),
      allowCredentials: [{ type: 'public-key', id: credId as BufferSource }],
      userVerification: 'required',
      timeout: 60_000,
      extensions: {
        prf: { eval: { first: salt as BufferSource } },
      } as AuthenticationExtensionsClientInputs,
    },
  })) as PublicKeyCredential | null
  const first = (cred?.getClientExtensionResults() as PrfResults | undefined)?.prf?.results?.first
  if (!first) throw new BioError('no prf result', 'noprf')
  return first
}

/** turn the fingerprint login on (needs the current PIN, i.e. the app unlocked with it) */
export async function enrollBio(pin: string): Promise<void> {
  try {
    const salt = random(32)
    const cred = (await navigator.credentials.create({
      publicKey: {
        rp: { name: 'Фінанси' },
        user: { id: random(16), name: 'finance-app', displayName: 'Фінанси' },
        challenge: random(32),
        pubKeyCredParams: [
          { type: 'public-key', alg: -7 },
          { type: 'public-key', alg: -257 },
        ],
        authenticatorSelection: {
          authenticatorAttachment: 'platform',
          residentKey: 'preferred',
          userVerification: 'required',
        },
        timeout: 60_000,
        extensions: { prf: { eval: { first: salt } } } as AuthenticationExtensionsClientInputs,
      },
    })) as PublicKeyCredential | null
    if (!cred) throw new BioError('no credential', 'failed')
    const ext = cred.getClientExtensionResults() as PrfResults
    if (ext.prf?.enabled === false) throw new BioError('prf disabled', 'noprf')
    const credId = new Uint8Array(cred.rawId)
    // some platforms give the secret right away; others only on the first sign-in
    const secret = ext.prf?.results?.first ?? (await prfSecret(credId, salt))
    const key = await keyFromPrf(secret)
    const iv = random(12)
    const data = await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv: iv as BufferSource },
      key,
      new TextEncoder().encode(pin),
    )
    const box: BioBox = {
      credId: b64(credId),
      salt: b64(salt),
      iv: b64(iv),
      data: b64(data),
      createdAt: Date.now(),
    }
    await setSetting('security.bio', box)
  } catch (e) {
    throw toBioError(e)
  }
}

/** biometric check → the PIN (null when the login is not set up) */
export async function unlockWithBio(): Promise<string | null> {
  const box = await getSetting('security.bio')
  if (!box) return null
  try {
    const key = await keyFromPrf(await prfSecret(unb64(box.credId), unb64(box.salt)))
    const plain = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: unb64(box.iv) as BufferSource },
      key,
      unb64(box.data) as BufferSource,
    )
    return new TextDecoder().decode(plain)
  } catch (e) {
    throw toBioError(e)
  }
}

export const disableBio = () => setSetting('security.bio', null)
