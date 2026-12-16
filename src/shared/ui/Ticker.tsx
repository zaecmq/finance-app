import { MASK } from './Money'
import { useEffect, useState } from 'react'
import { CURRENCIES, decimalsOf, intlLocale } from '../lib/money'

/** Format a float amount in minor units with a chosen number of decimals. */
export function formatFloat(
  minor: number,
  currency: string,
  lang: string,
  digits: number,
  signed = false,
): string {
  const iso = (CURRENCIES as Record<string, { iso: boolean }>)[currency]?.iso ?? false
  const nf = new Intl.NumberFormat(intlLocale(lang), {
    ...(iso ? { style: 'currency', currency, currencyDisplay: 'narrowSymbol' } : {}),
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
    signDisplay: signed ? 'exceptZero' : 'auto',
  })
  const text = nf.format(minor / 10 ** decimalsOf(currency))
  return iso ? text : `${text} ${currency}`
}

/**
 * A number that keeps growing in real time: base + perSecond × seconds since `at`.
 * Updates itself ~10×/s without re-rendering the rest of the page.
 */
export function Ticker({
  base,
  perSecond,
  at,
  currency,
  lang,
  digits = 2,
  signed = false,
  hidden = false,
  className = '',
}: {
  base: number
  perSecond: number
  at: number
  currency: string
  lang: string
  digits?: number
  signed?: boolean
  hidden?: boolean
  className?: string
}) {
  const live = perSecond > 0 && !hidden
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (!live) return
    const id = setInterval(() => setNow(Date.now()), 100)
    return () => clearInterval(id)
  }, [live])
  const v = base + (live ? (perSecond * Math.max(0, now - at)) / 1000 : 0)
  return (
    <span className={`tabular ${className}`}>
      {hidden ? MASK : formatFloat(v, currency, lang, digits, signed)}
    </span>
  )
}
