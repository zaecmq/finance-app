import { Check, RotateCcw, Search } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { haptic } from '../../shared/lib/haptic'
import { DISPLAY_CURRENCIES, isFiatCode } from '../../shared/lib/money'
import { usePrefs } from '../../shared/prefs/store'
import { GlassCard } from '../../shared/ui/GlassCard'
import { Sheet } from '../../shared/ui/Sheet'
import { refreshRates, useRates } from './useRates'

/** shown first in the list, in this order */
const POPULAR = ['UAH', 'USD', 'EUR', 'PLN', 'GBP', 'CHF', 'CZK', 'USDT']

function currencyName(code: string, lang: string): string {
  if (code === 'USDT') return 'Tether (USDT)'
  if (code === 'USDC') return 'USD Coin (USDC)'
  try {
    return new Intl.DisplayNames([lang], { type: 'currency' }).of(code) ?? code
  } catch {
    return code
  }
}

/**
 * The three currencies on the UAH / USD / EUR switch (Home, Savings).
 * Tap a slot → pick any currency we have a rate for.
 */
export function DisplayCurrencies() {
  const { t, i18n } = useTranslation()
  const lang = i18n.language
  const { displayCurrencies, setDisplayCurrencies } = usePrefs()
  const { rates } = useRates()
  const [slot, setSlot] = useState<number | null>(null)
  const [query, setQuery] = useState('')

  const codes = useMemo(() => {
    const all = new Set(['UAH', ...Object.keys(rates ?? {})])
    const list = [...all].filter((c) => isFiatCode(c) || c === 'USDT' || c === 'USDC')
    return list.sort((a, b) => {
      const pa = POPULAR.indexOf(a)
      const pb = POPULAR.indexOf(b)
      if (pa >= 0 || pb >= 0) return (pa < 0 ? 99 : pa) - (pb < 0 ? 99 : pb)
      return a.localeCompare(b)
    })
  }, [rates])

  // Monobank gives only a handful of currencies — fetch the full NBU list once for choosing
  useEffect(() => {
    if (slot !== null && codes.length < 12 && navigator.onLine) void refreshRates('nbu')
  }, [slot, codes.length])

  const q = query.trim().toLowerCase()
  const shown = q
    ? codes.filter(
        (c) => c.toLowerCase().includes(q) || currencyName(c, lang).toLowerCase().includes(q),
      )
    : codes

  const pick = (code: string) => {
    if (slot === null) return
    haptic(5)
    const next = [...displayCurrencies]
    const already = next.indexOf(code)
    // picking one that is already on the switch swaps the two places
    if (already >= 0) next[already] = next[slot]
    next[slot] = code
    setDisplayCurrencies(next)
    setSlot(null)
    setQuery('')
  }

  const rateLine = (code: string) => {
    const r = rates?.[code]
    if (code === 'UAH' || !r) return null
    return `1 ${code} = ${r.toLocaleString(lang, { maximumFractionDigits: r < 1 ? 4 : 2 })} ₴`
  }

  const isDefault = DISPLAY_CURRENCIES.every((c, i) => displayCurrencies[i] === c)

  return (
    <GlassCard className="flex flex-col gap-3">
      <div>
        <p className="font-medium">{t('currencies.title')}</p>
        <p className="text-sm text-muted">{t('currencies.hint')}</p>
      </div>
      <div className="grid grid-cols-3 gap-2">
        {displayCurrencies.map((c, i) => (
          <button
            key={i}
            type="button"
            onClick={() => setSlot(i)}
            aria-label={t('currencies.change', { code: c })}
            className="flex min-h-16 flex-col items-center justify-center rounded-2xl bg-surface-2/60 px-2 py-2 ring-1 ring-line transition-colors hover:ring-accent/60 active:bg-surface-2"
          >
            <span className="text-lg font-bold">{c}</span>
            <span className="w-full truncate text-center text-[11px] text-muted">
              {currencyName(c, lang)}
            </span>
          </button>
        ))}
      </div>
      {!isDefault && (
        <button
          type="button"
          onClick={() => setDisplayCurrencies([...DISPLAY_CURRENCIES])}
          className="flex min-h-11 items-center justify-center gap-2 self-start rounded-full px-3 text-sm text-lavender hover:bg-surface-2/60"
        >
          <RotateCcw size={15} aria-hidden />
          {t('currencies.reset')}
        </button>
      )}

      <Sheet
        open={slot !== null}
        onClose={() => {
          setSlot(null)
          setQuery('')
        }}
        title={t('currencies.pick')}
      >
        <label className="mb-3 flex min-h-12 items-center gap-2 rounded-2xl bg-surface-2/60 px-3 ring-1 ring-line focus-within:ring-accent">
          <Search size={18} className="shrink-0 text-muted" aria-hidden />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t('currencies.search')}
            className="min-w-0 flex-1 bg-transparent outline-none placeholder:text-muted"
          />
        </label>
        <div className="flex flex-col gap-1">
          {shown.map((c) => {
            const active = slot !== null && displayCurrencies[slot] === c
            const elsewhere = !active && displayCurrencies.includes(c)
            return (
              <button
                key={c}
                type="button"
                onClick={() => pick(c)}
                className={`flex min-h-14 w-full items-center gap-3 rounded-2xl px-2 py-2 text-left transition-colors ${
                  active ? 'bg-accent/15 ring-1 ring-accent/40' : 'hover:bg-surface-2/60'
                }`}
              >
                <span className="grid h-10 w-14 shrink-0 place-items-center rounded-xl bg-surface-2 text-sm font-bold">
                  {c}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">{currencyName(c, lang)}</span>
                  <span className="tabular block truncate text-xs text-muted">
                    {elsewhere ? t('currencies.swap') : rateLine(c)}
                  </span>
                </span>
                <span className="grid w-5 place-items-center text-lavender">
                  {active && <Check size={18} />}
                </span>
              </button>
            )
          })}
          {shown.length === 0 && (
            <p className="py-6 text-center text-sm text-muted">{t('currencies.nothing')}</p>
          )}
        </div>
      </Sheet>
    </GlassCard>
  )
}
