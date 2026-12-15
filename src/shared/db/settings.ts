import { useLiveQuery } from 'dexie-react-hooks'
import { db } from './db'

/** App settings stored in the database (they travel with export/import). */
export interface Settings {
  'rates.source': 'nbu' | 'mono'
  /** day of month the financial period starts (1–28) */
  'period.startDay': number
  /** last account used in the add form */
  'tx.lastAccountId': string | null
  /** ms of the last successful export */
  'backup.lastExportAt': number | null
  /** quick input: word → category id, learned from the user's corrections */
  'quick.learned': Record<string, string>
  /** PIN: PBKDF2 hash (never the PIN itself) */
  'security.pin': PinHash | null
  /** lock after this many minutes in the background / without touches (0 = right away) */
  'security.autoLockMin': number
}

export interface PinHash {
  salt: string
  hash: string
  iterations: number
  length: number
}

export const SETTING_DEFAULTS: Settings = {
  'rates.source': 'nbu',
  'period.startDay': 1,
  'tx.lastAccountId': null,
  'backup.lastExportAt': null,
  'quick.learned': {},
  'security.pin': null,
  'security.autoLockMin': 1,
}

export async function getSetting<K extends keyof Settings>(key: K): Promise<Settings[K]> {
  const row = await db.settings.get(key)
  return (row?.value as Settings[K] | undefined) ?? SETTING_DEFAULTS[key]
}

export async function setSetting<K extends keyof Settings>(key: K, value: Settings[K]) {
  await db.settings.put({ key, value, updatedAt: Date.now() })
}

export function useSetting<K extends keyof Settings>(key: K): Settings[K] {
  const v = useLiveQuery(() => db.settings.get(key), [key])
  return (v?.value as Settings[K] | undefined) ?? SETTING_DEFAULTS[key]
}
