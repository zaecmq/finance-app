/**
 * Money is stored as integers in minor units (kopiyky / cents) so that
 * 0.1 + 0.2 problems never appear. Crypto with many decimals will use
 * string decimals later (Phase 3).
 */

export const CURRENCIES = {
  UAH: { decimals: 2, iso: true },
  USD: { decimals: 2, iso: true },
  EUR: { decimals: 2, iso: true },
  USDT: { decimals: 2, iso: false },
  USDC: { decimals: 2, iso: false },
} as const

export type CurrencyCode = keyof typeof CURRENCIES

export const DISPLAY_CURRENCIES: CurrencyCode[] = ['UAH', 'USD', 'EUR']

const fiatCache = new Map<string, boolean>()
/** A real ISO 4217 currency the browser can format with its symbol (PLN, GBP, JPY…). */
export function isFiatCode(code: string): boolean {
  const known = (CURRENCIES as Record<string, { iso: boolean }>)[code]
  if (known) return known.iso
  if (!/^[A-Z]{3}$/.test(code) || /^X[A-Z]{2}$/.test(code)) return false // XAU, XDR… are not money
  let ok = fiatCache.get(code)
  if (ok === undefined) {
    try {
      new Intl.NumberFormat('en', { style: 'currency', currency: code })
      ok = true
    } catch {
      ok = false
    }
    fiatCache.set(code, ok)
  }
  return ok
}

export function decimalsOf(currency: string): number {
  return (CURRENCIES as Record<string, { decimals: number }>)[currency]?.decimals ?? 2
}

/**
 * Parse what a person types ("1 234,56", "1234.5", "-60") into minor units.
 * Returns null when the text is not a number.
 */
export function parseAmount(input: string, currency: string = 'UAH'): number | null {
  const decimals = decimalsOf(currency)
  const cleaned = input
    .trim()
    .replace(/[\s  ']/g, '')
    .replace(',', '.')
  if (!/^[-+]?\d*(\.\d*)?$/.test(cleaned) || !/\d/.test(cleaned)) return null
  const negative = cleaned.startsWith('-')
  const unsigned = cleaned.replace(/^[-+]/, '')
  const [whole = '0', frac = ''] = unsigned.split('.')
  // round half up on the first dropped digit
  const kept = frac.slice(0, decimals).padEnd(decimals, '0')
  let minor = Number(whole || '0') * 10 ** decimals + Number(kept || '0')
  if (Number(frac.charAt(decimals) || '0') >= 5) minor += 1
  if (!Number.isSafeInteger(minor)) return null
  return negative ? -minor : minor
}

export function toMajor(minor: number, currency: string = 'UAH'): number {
  return minor / 10 ** decimalsOf(currency)
}

const localeMap: Record<string, string> = { uk: 'uk-UA', en: 'en-US', ru: 'ru-UA' }

export function intlLocale(lang: string): string {
  return localeMap[lang] ?? lang
}

export interface FormatOptions {
  lang?: string
  /** show "+" for positive values (incomes) */
  signed?: boolean
  /** drop the fraction when it is zero: 1 200 ₴ instead of 1 200,00 ₴ */
  compactZeroFraction?: boolean
}

export function formatMoney(minor: number, currency: string, opts: FormatOptions = {}): string {
  const { lang = 'uk', signed = false, compactZeroFraction = false } = opts
  const decimals = decimalsOf(currency)
  const iso = isFiatCode(currency)
  const fractionDigits = compactZeroFraction && minor % 10 ** decimals === 0 ? 0 : decimals
  const nf = new Intl.NumberFormat(intlLocale(lang), {
    ...(iso ? { style: 'currency', currency, currencyDisplay: 'narrowSymbol' } : {}),
    minimumFractionDigits: fractionDigits,
    maximumFractionDigits: fractionDigits,
    signDisplay: signed ? 'exceptZero' : 'auto',
  })
  const text = nf.format(toMajor(minor, currency))
  return iso ? text : `${text} ${currency}`
}
