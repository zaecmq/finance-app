import { format, startOfMonth } from 'date-fns'
import { CalendarClock, Plus, TrendingUp, Wallet } from 'lucide-react'
import { useEffect, useMemo } from 'react'
import { db } from '../../shared/db/db'
import { stackDuplicates } from './stack'
import { useTranslation } from 'react-i18next'
import { useAccounts, useBalances, useTransactions } from '../../shared/data/hooks'
import { dfLocale } from '../../shared/lib/dates'
import { usePrefs } from '../../shared/prefs/store'
import { IconBadge } from '../../shared/ui/Field'
import { GlassCard, SectionTitle } from '../../shared/ui/GlassCard'
import { Page } from '../../shared/ui/Page'
import { Segmented } from '../../shared/ui/Segmented'
import { formatFloat, Ticker } from '../../shared/ui/Ticker'
import { totalIn } from '../accounts/balances'
import { useRates } from '../rates/useRates'
import { liabilities } from '../payments/calc'
import { GoalsSection } from '../goals/GoalsSection'
import { useDebts, useLoans } from '../payments/hooks'
import { upcomingPayouts } from './calc'
import { CoinBadge, HoldingCard, KIND_META, relativeDay } from './HoldingCard'
import { savingsTotals, useHoldingStates, useNow, valueIn } from './hooks'
import { useHoldingSheets } from './store'
import { isStock, isWalletHolding, type Holding, type HoldingKind } from './types'
import { syncBingxIfStale } from '../bingx/sync'
import { syncTonIfStale } from '../ton/sync'
import { syncAddressWalletsIfStale } from '../wallets/sync'
import { syncExchangesIfStale } from '../exchanges/sync'
import { Money, maskText } from '../../shared/ui/Money'

const ORDER: HoldingKind[] = ['deposit', 'bond', 'earn', 'crypto']
/** sections on the page: shares get their own, separate from coins */
const GROUPS = ['deposit', 'bond', 'earn', 'exchange', 'wallet', 'crypto', 'stock'] as const
/** exchanges and wallets are separate lists */
const groupOf = (h: Holding) =>
  isStock(h) ? 'stock' : h.kind === 'exchange' && isWalletHolding(h) ? 'wallet' : h.kind

export function SavingsPage() {
  const { t, i18n } = useTranslation()
  const lang = i18n.language
  const { hideAmounts: hide, displayCurrency, setDisplayCurrency, displayCurrencies } = usePrefs()
  const add = useHoldingSheets((s) => s.add)
  // one position per coin / bond issue: merge older duplicates
  useEffect(() => {
    void stackDuplicates(db)
    // the BingX account: fresh numbers when the page opens
    void syncBingxIfStale()
    // TON wallets too
    void syncTonIfStale()
    void syncAddressWalletsIfStale()
    void syncExchangesIfStale()
  }, [])
  const now = useNow(5000)
  const { items, pricesError } = useHoldingStates(now)
  const { rates } = useRates()
  const accounts = useAccounts().filter((a) => !a.archived)
  const balances = useBalances(useAccounts(), useTransactions())

  const totals = savingsTotals(items, displayCurrency, rates)
  const accTotal = totalIn(displayCurrency, accounts, balances, rates).total
  const debt = liabilities(useLoans(), useDebts(), rates, displayCurrency)
  const debtNet = debt.owed - debt.owe
  const byName = new Map(items.map((x) => [x.holding.id, x.holding]))
  const active = items.filter((x) => !x.holding.archived)
  const archived = items.filter((x) => x.holding.archived)

  const upcoming = upcomingPayouts(items, now, 5)

  // payout calendar: next 6 months, grouped by month (daily/weekly earn is too noisy for a calendar)
  const calendar = useMemo(() => {
    const until = now + 183 * 86_400_000
    const events = active
      .filter(({ holding }) => !(holding.kind === 'earn' && holding.accrual !== 'monthly'))
      .flatMap(({ state }) =>
        state.events.filter((e) => e.date > now && e.date <= until && e.kind !== 'capitalization'),
      )
      .sort((a, b) => a.date - b.date)
    const groups = new Map<number, typeof events>()
    for (const e of events) {
      const k = startOfMonth(e.date).getTime()
      groups.set(k, [...(groups.get(k) ?? []), e])
    }
    return [...groups.entries()]
  }, [active, now])

  const fmt = (v: number, cur: string = displayCurrency, signed = false) =>
    formatFloat(v, cur, lang, 2, signed)
  const m = (v: number, cur: string = displayCurrency, signed = false) => (
    <Money>{fmt(v, cur, signed)}</Money>
  )

  return (
    <Page
      title={t('savings.title')}
      action={
        <button
          type="button"
          onClick={() => add()}
          aria-label={t('savings.add')}
          className="grid size-11 place-items-center rounded-full bg-accent text-accent-contrast"
        >
          <Plus size={22} />
        </button>
      }
    >
      <div className="grid gap-5 lg:grid-cols-[1.2fr_1fr] [&>*]:min-w-0">
        <GlassCard strong className="relative overflow-hidden lg:col-span-2">
          <div className="pointer-events-none absolute -top-20 -right-10 size-56 rounded-full bg-accent/25 blur-3xl" />
          <div className="relative flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-sm text-muted">{t('savings.total')}</p>
              <Ticker
                base={totals.value}
                perSecond={totals.perSecond}
                at={now}
                currency={displayCurrency}
                lang={lang}
                hidden={hide}
                className="block text-4xl font-bold tracking-tight"
              />
              <p className="mt-1 text-sm text-muted">
                {t('savings.earnedAll')}:{' '}
                <span className="text-income">{m(totals.earned, displayCurrency, true)}</span>
              </p>
              {totals.perSecond > 0 && (
                <p className="mt-0.5 flex items-center gap-1.5 text-sm text-muted">
                  <span className="relative flex size-2">
                    <span className="absolute inline-flex size-full animate-ping rounded-full bg-income opacity-60 motion-reduce:hidden" />
                    <span className="relative inline-flex size-2 rounded-full bg-income" />
                  </span>
                  {t('savings.perDay', { value: maskText(hide, fmt(totals.perSecond * 86_400)) })}
                </p>
              )}
            </div>
            <div className="w-44">
              <Segmented<string>
                size="sm"
                ariaLabel={t('home.displayCurrency')}
                value={displayCurrency}
                onChange={setDisplayCurrency}
                options={displayCurrencies.map((c) => ({ value: c, label: c }))}
              />
            </div>
          </div>
          <div className="relative mt-4 grid grid-cols-2 gap-2 border-t border-line pt-3 text-sm">
            <div>
              <p className="flex items-center gap-1.5 text-muted">
                <Wallet size={14} /> {t('savings.onAccounts')}
              </p>
              <p className="tabular font-semibold">{m(accTotal)}</p>
            </div>
            <div>
              <p className="flex items-center gap-1.5 text-muted">
                <TrendingUp size={14} /> {t('savings.netWorth')}
              </p>
              <Ticker
                base={accTotal + totals.value + debtNet}
                perSecond={totals.perSecond}
                at={now}
                currency={displayCurrency}
                lang={lang}
                hidden={hide}
                className="block font-semibold"
              />
              {debtNet !== 0 && (
                <p className="text-xs text-muted">
                  {t('savings.withDebts', {
                    value: maskText(hide, fmt(debtNet, displayCurrency, true)),
                  })}
                </p>
              )}
            </div>
          </div>
          {(totals.missing.length > 0 || pricesError) && (
            <p className="relative mt-2 text-xs text-muted">
              {totals.missing.length > 0 &&
                t('home.missingRates', { list: totals.missing.join(', ') })}
              {pricesError && ` ${t('savings.pricesError')}`}
            </p>
          )}
        </GlassCard>

        <GoalsSection items={items} />

        {items.length === 0 ? (
          <GlassCard className="flex flex-col gap-3 lg:col-span-2">
            <p className="font-semibold">{t('savings.emptyTitle')}</p>
            <p className="text-sm text-muted">{t('savings.emptyText')}</p>
            <div className="grid grid-cols-2 gap-2">
              {ORDER.map((k) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => add(k)}
                  className="flex items-center gap-2.5 rounded-2xl bg-surface-2/60 p-3 text-left ring-1 ring-line hover:bg-surface-2"
                >
                  <IconBadge icon={KIND_META[k].icon} color={KIND_META[k].color} size={36} />
                  <span className="text-sm font-medium">{t(`savings.kinds.${k}`)}</span>
                </button>
              ))}
            </div>
          </GlassCard>
        ) : (
          <div className="flex flex-col gap-5">
            {GROUPS.map((k) => {
              const list = active.filter((x) => groupOf(x.holding) === k)
              if (!list.length) return null
              return (
                <section key={k}>
                  <SectionTitle>{t(`savings.groups.${k}`)}</SectionTitle>
                  <div className="flex flex-col gap-2">
                    {list.map((x) => (
                      <HoldingCard key={x.holding.id} item={x} now={now} />
                    ))}
                  </div>
                </section>
              )
            })}
            {archived.length > 0 && (
              <section>
                <SectionTitle>{t('accounts.archived')}</SectionTitle>
                <div className="flex flex-col gap-2">
                  {archived.map((x) => (
                    <HoldingCard key={x.holding.id} item={x} now={now} />
                  ))}
                </div>
              </section>
            )}
          </div>
        )}

        {items.length > 0 && (
          <div className="flex flex-col gap-5">
            <section>
              <SectionTitle>{t('savings.upcoming')}</SectionTitle>
              <GlassCard padded={false} className="p-2">
                {upcoming.length === 0 ? (
                  <p className="px-3 py-6 text-center text-sm text-muted">
                    {t('savings.noUpcoming')}
                  </p>
                ) : (
                  upcoming.map((e, i) => {
                    const h = byName.get(e.holdingId)
                    const inDisplay = valueIn(e.amount, e.currency, displayCurrency, rates)
                    return (
                      <div
                        key={`${e.holdingId}-${e.date}-${i}`}
                        className="flex items-center gap-3 px-2 py-2"
                      >
                        {h &&
                          (h.kind === 'crypto' ? (
                            <CoinBadge symbol={h.symbol} size={38} stock={isStock(h)} />
                          ) : (
                            <IconBadge
                              icon={KIND_META[h.kind].icon}
                              color={KIND_META[h.kind].color}
                              size={38}
                            />
                          ))}
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-medium">{h?.name}</span>
                          <span className="block text-xs text-muted">
                            {t(`savings.event.${e.kind}`)} · {relativeDay(e.date, lang)}
                          </span>
                        </span>
                        <span className="shrink-0 text-right">
                          <span className="tabular block text-sm font-semibold text-income">
                            {m(
                              e.amount,
                              e.currency,
                              e.kind !== 'principal' && e.kind !== 'redemption',
                            )}
                          </span>
                          {e.currency !== displayCurrency && inDisplay !== null && (
                            <span className="tabular block text-xs text-muted">
                              ≈ {m(inDisplay)}
                            </span>
                          )}
                        </span>
                      </div>
                    )
                  })
                )}
              </GlassCard>
            </section>

            {calendar.length > 0 && (
              <section>
                <SectionTitle>
                  <span className="flex items-center gap-2">
                    <CalendarClock size={16} /> {t('savings.calendar')}
                  </span>
                </SectionTitle>
                <GlassCard className="flex flex-col gap-3">
                  {calendar.map(([month, events]) => {
                    const sum = events.reduce(
                      (s, e) => s + (valueIn(e.amount, e.currency, displayCurrency, rates) ?? 0),
                      0,
                    )
                    return (
                      <div key={month}>
                        <div className="mb-1 flex justify-between text-[13px] font-semibold text-muted">
                          <span className="first-letter:uppercase">
                            {format(month, 'LLLL yyyy', { locale: dfLocale(lang) })}
                          </span>
                          <span className="tabular">{m(sum)}</span>
                        </div>
                        {events.map((e, i) => (
                          <div key={i} className="flex justify-between gap-2 py-0.5 text-sm">
                            <span className="truncate">
                              <span className="tabular text-muted">{format(e.date, 'dd.MM')}</span>{' '}
                              {byName.get(e.holdingId)?.name}
                            </span>
                            <span className="tabular shrink-0">{m(e.amount, e.currency)}</span>
                          </div>
                        ))}
                      </div>
                    )
                  })}
                </GlassCard>
              </section>
            )}
          </div>
        )}
      </div>
    </Page>
  )
}
