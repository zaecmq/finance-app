import {
  DEFAULT_REMINDER_PREFS,
  type ReminderItem,
  type ReminderPrefs,
} from '../../features/reminders/types'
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
  /** fingerprint / Face ID: the PIN encrypted with a key the passkey gives after biometrics */
  'security.bio': BioBox | null
  /** lock after this many minutes in the background / without touches (0 = right away) */
  'security.autoLockMin': number
  /** reminders: on/off, what to remind about, the computed queue and what was already shown */
  'reminders.enabled': boolean
  'reminders.prefs': ReminderPrefs
  'reminders.queue': ReminderItem[]
  'reminders.shown': string[]
  /** wishlist: price (UAH kopiyky) from which the 24-hour rule applies; 0 = off */
  'wishlist.threshold': number
  /** what an hour of my work brings (UAH kopiyky); 0 = not set */
  'wishlist.hourRate': number
  /** tokens / keys, encrypted with the PIN when one is set (see features/security/secrets.ts) */
  secrets: Record<string, SecretBox>
  /** Monobank: which bank accounts / jars are linked to which app accounts */
  'mono.links': Record<string, MonoLink>
  /** Monobank: owner name and the last known list of cards and jars */
  'mono.client': MonoClientCache | null
  /** Monobank: fetch new operations when the app opens */
  'mono.auto': boolean
  /** Monobank: description → category the user picked (learned from corrections) */
  'mono.rules': Record<string, string>
  /** AI (Gemini): the model to use (picked automatically, can be changed) */
  'ai.model': string | null
  /** AI: 'fast' = the light model (Flash-Lite) for everything, 'smart' = the model above */
  'ai.speed': 'fast' | 'smart'
  /** AI: the light model for 'fast' (picked automatically from the key's models) */
  'ai.fastModel': string | null
  /** AI: the assistant may see my sums (balances, month totals) when I ask it something */
  'ai.shareNumbers': boolean
  /** BingX: address of the user's own Cloudflare Worker that passes requests to the exchange */
  'bingx.proxy': string | null
  /** Monobank: app accounts that were ever linked (to offer cleaning up after unlinking) */
  'mono.everLinked': string[]
  /** Monobank: what happened on the last syncs (newest first), to understand problems */
  'mono.log': MonoLogEntry[]
  /** ФОП (sole trader on the single tax): off unless the user has one */
  fop: FopSettings
}

export interface FopSettings {
  enabled: boolean
  group: 1 | 2 | 3
  /** groups 1–2: the monthly single tax set by the local council (kopiyky); null = the maximum */
  monthlyTax: number | null
  /** group 3: VAT payer → 3 % instead of 5 % */
  vat: boolean
  /** no ЄСВ for oneself (pensioners, those employed elsewhere…) */
  esvExempt: boolean
  /** taxes are counted from this moment (ms) — when the user started keeping track here */
  since: number
  /** corrections of the year's minimum wage / subsistence minimum (kopiyky), by year */
  overrides: Record<string, { mzp?: number; pm?: number }>
}

export type MonoLogEntry =
  | { at: number; kind: 'check'; changed: string[] }
  | {
      at: number
      kind: 'statement'
      account: string
      items: number
      added: number
      matched: number
      newest?: { at: number; text: string; amount: number; currency: string }
    }
  | { at: number; kind: 'lag'; account: string }
  | { at: number; kind: 'error'; message: string }

export type SecretBox =
  { enc: false; value: string } | { enc: true; salt: string; iv: string; data: string }

export interface MonoLink {
  accountId: string
  kind: 'card' | 'jar'
  /** card credit limit (minor units): own money = bank balance − limit */
  creditLimit: number
  /** operations are imported up to this moment (ms) */
  syncedTo: number
  /** own money on the bank side and when it was known: the app balance is kept equal to it */
  bankBalance?: number
  bankBalanceAt?: number
}

export interface MonoClientCache {
  name: string
  fetchedAt: number
  items: {
    id: string
    kind: 'card' | 'jar'
    title: string
    currency: string
    /** own money, minor units */
    balance: number
    creditLimit: number
    /** card type (black, white, iron…) */
    cardType?: string
    pan?: string
  }[]
}

/** see features/security/biometric.ts */
export interface BioBox {
  credId: string
  salt: string
  iv: string
  data: string
  createdAt: number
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
  'security.bio': null,
  'security.autoLockMin': 1,
  'reminders.enabled': false,
  'reminders.prefs': DEFAULT_REMINDER_PREFS,
  'reminders.queue': [],
  'reminders.shown': [],
  'wishlist.threshold': 100_000,
  'wishlist.hourRate': 0,
  secrets: {},
  'mono.links': {},
  'mono.client': null,
  'mono.auto': true,
  'mono.rules': {},
  'mono.log': [],
  'mono.everLinked': [],
  'ai.model': null,
  'ai.speed': 'fast',
  'ai.fastModel': null,
  'ai.shareNumbers': false,
  'bingx.proxy': null,
  fop: {
    enabled: false,
    group: 3,
    monthlyTax: null,
    vat: false,
    esvExempt: false,
    since: 0,
    overrides: {},
  },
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
