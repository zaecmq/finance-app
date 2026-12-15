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
}

export const SETTING_DEFAULTS: Settings = {
  'rates.source': 'nbu',
  'period.startDay': 1,
  'tx.lastAccountId': null,
  'backup.lastExportAt': null,
  'quick.learned': {},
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
