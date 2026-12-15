import { formatDistanceToNow } from 'date-fns'
import { RefreshCw } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { setSetting } from '../../shared/db/settings'
import { dfLocale } from '../../shared/lib/dates'
import type { RateSource } from '../../shared/lib/rates'
import { GlassCard, SectionTitle } from '../../shared/ui/GlassCard'
import { usePrefs } from '../../shared/prefs/store'
import { Segmented } from '../../shared/ui/Segmented'
import { useRates } from './useRates'

const SHOWN = ['USD', 'EUR', 'PLN']

export function RatesSection({ bare }: { bare?: boolean } = {}) {
  const { t, i18n } = useTranslation()
  const { snapshot, rates, source, fallback, loading, error, refresh } = useRates()
  // the currencies on the switch first, then the usual ones
  const picked = usePrefs((st) => st.displayCurrencies).filter((c) => c !== 'UAH')
  const shownCodes = [...new Set([...picked, ...SHOWN])].filter((c) => rates?.[c]).slice(0, 5)
  const fmt = (v: number) =>
    v.toLocaleString(i18n.language, { minimumFractionDigits: 2, maximumFractionDigits: 4 })

  return (
    <section>
      {!bare && <SectionTitle>{t('rates.title')}</SectionTitle>}
      <GlassCard className="flex flex-col gap-3">
        <Segmented<RateSource>
          ariaLabel={t('rates.source')}
          value={source}
          onChange={(s) => void setSetting('rates.source', s)}
          options={[
            { value: 'nbu', label: t('rates.nbu') },
            { value: 'mono', label: 'Monobank' },
          ]}
        />
        {snapshot ? (
          <div className="flex flex-col">
            {snapshot.source === 'mono' && snapshot.buySell && (
              <div className="grid grid-cols-[1fr_auto_auto] gap-x-5 px-1 pb-1 text-xs text-muted">
                <span />
                <span className="text-right">{t('rates.buy')}</span>
                <span className="text-right">{t('rates.sell')}</span>
              </div>
            )}
            {shownCodes.map((c) => {
              const bs = snapshot.buySell?.[c]
              return (
                <div
                  key={c}
                  className="tabular grid min-h-10 grid-cols-[1fr_auto_auto] items-center gap-x-5 px-1"
                >
                  <span className="font-medium">1 {c}</span>
                  {bs ? (
                    <>
                      <span className="text-right">{fmt(bs.buy)} ₴</span>
                      <span className="text-right">{fmt(bs.sell)} ₴</span>
                    </>
                  ) : (
                    <>
                      <span />
                      <span className="text-right">{fmt(rates?.[c] ?? 0)} ₴</span>
                    </>
                  )}
                </div>
              )
            })}
          </div>
        ) : (
          <p className="text-sm text-muted">{loading ? t('rates.loading') : t('rates.none')}</p>
        )}
        <div className="flex items-center gap-2 border-t border-line pt-3">
          <p className="min-w-0 flex-1 text-xs text-muted">
            {snapshot &&
              t('rates.updated', {
                ago: formatDistanceToNow(snapshot.fetchedAt, {
                  addSuffix: true,
                  locale: dfLocale(i18n.language),
                }),
              })}
            {fallback && ` · ${t('rates.fallback')}`}
            {error && <span className="block text-expense">{t('rates.error')}</span>}
          </p>
          <button
            type="button"
            onClick={refresh}
            disabled={loading}
            aria-label={t('rates.refresh')}
            className="grid size-11 place-items-center rounded-full text-lavender hover:bg-surface-2 disabled:opacity-50"
          >
            <RefreshCw size={18} className={loading ? 'animate-spin' : ''} />
          </button>
        </div>
      </GlassCard>
    </section>
  )
}
