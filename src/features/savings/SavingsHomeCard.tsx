import { Plus, Sparkles } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { usePrefs } from '../../shared/prefs/store'
import { GlassCard, SectionTitle } from '../../shared/ui/GlassCard'
import { formatFloat, Ticker } from '../../shared/ui/Ticker'
import { useRates } from '../rates/useRates'
import { upcomingPayouts } from './calc'
import { relativeDay } from './HoldingCard'
import { savingsTotals, useHoldingStates, useNow } from './hooks'
import { useHoldingSheets } from './store'

/** "Live savings" block on the home screen. */
export function SavingsHomeCard() {
  const { t, i18n } = useTranslation()
  const lang = i18n.language
  const { hideAmounts: hide, displayCurrency } = usePrefs()
  const add = useHoldingSheets((s) => s.add)
  const now = useNow(5000)
  const { items } = useHoldingStates(now)
  const { rates } = useRates()
  const totals = savingsTotals(items, displayCurrency, rates)
  const next = upcomingPayouts(items, now, 1)[0]
  const nextHolding = next && items.find((x) => x.holding.id === next.holdingId)?.holding

  return (
    <section>
      <SectionTitle
        action={
          <span className="flex items-center gap-3">
            {items.length > 0 && totals.perSecond > 0 && (
              <span className="flex items-center gap-1.5 text-xs font-medium text-income">
                <span className="relative flex size-2">
                  <span className="absolute inline-flex size-full animate-ping rounded-full bg-income opacity-60 motion-reduce:hidden" />
                  <span className="relative inline-flex size-2 rounded-full bg-income" />
                </span>
                {t('home.live')}
              </span>
            )}
            {items.length > 0 && (
              <Link to="/savings" className="text-sm font-medium text-lavender">
                {t('common.all')}
              </Link>
            )}
          </span>
        }
      >
        {t('home.savingsLive')}
      </SectionTitle>
      <GlassCard strong className="relative overflow-hidden">
        <div className="pointer-events-none absolute -top-16 -right-10 size-44 rounded-full bg-accent/25 blur-3xl" />
        {items.length === 0 ? (
          <div className="relative flex flex-col gap-3">
            <div className="flex items-start justify-between gap-4">
              <p className="text-sm text-muted">{t('home.noPayouts')}</p>
              <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-accent/20 text-lavender">
                <Sparkles size={20} aria-hidden />
              </span>
            </div>
            <button
              type="button"
              onClick={() => add()}
              className="flex min-h-11 items-center justify-center gap-2 rounded-2xl bg-accent/20 font-medium text-lavender"
            >
              <Plus size={18} /> {t('savings.add')}
            </button>
          </div>
        ) : (
          <Link to="/savings" className="relative block">
            <Ticker
              base={totals.value}
              perSecond={totals.perSecond}
              at={now}
              currency={displayCurrency}
              lang={lang}
              hidden={hide}
              className="block text-3xl font-bold tracking-tight"
            />
            {totals.perSecond > 0 && (
              <p className="mt-0.5 text-sm text-muted">
                {t('savings.perDay', {
                  value: hide
                    ? '••••'
                    : formatFloat(totals.perSecond * 86_400, displayCurrency, lang, 2),
                })}
              </p>
            )}
            <p className="mt-2 text-sm text-muted">
              {t('home.nextPayout')}:{' '}
              {next && nextHolding ? (
                <span className="text-text">
                  <span className="text-income">
                    {hide
                      ? '••••'
                      : formatFloat(
                          next.amount,
                          next.currency,
                          lang,
                          2,
                          next.kind !== 'principal' && next.kind !== 'redemption',
                        )}
                  </span>{' '}
                  · {nextHolding.name} · {relativeDay(next.date, lang)}
                </span>
              ) : (
                <span className="text-text">—</span>
              )}
            </p>
          </Link>
        )}
      </GlassCard>
    </section>
  )
}
