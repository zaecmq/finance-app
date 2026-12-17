import { addMonths, format } from 'date-fns'
import { useSetting } from '../../shared/db/settings'
import { periodContaining } from '../../shared/lib/period'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useAccounts, useBalances, useTransactions } from '../../shared/data/hooks'
import { dfLocale } from '../../shared/lib/dates'
import { convert } from '../../shared/lib/rates'
import { usePrefs } from '../../shared/prefs/store'
import { SectionTitle } from '../../shared/ui/GlassCard'
import { Page } from '../../shared/ui/Page'
import { totalIn } from '../accounts/balances'
import { useDebts, useLoans, useRecurring } from '../payments/hooks'
import { useRates } from '../rates/useRates'
import { useHoldingStates } from '../savings/hooks'
import { AccountSwitch } from '../transactions/AccountSwitch'
import { forecastMonthEnd } from './calc'
import { CalendarView } from './CalendarView'
import { useFop } from '../fop/useFop'
import { usePeriodLabel } from '../fop/labels'
import { CategoryBreakdown } from './CategoryBreakdown'
import { ForecastCard } from './ForecastCard'
import { BalanceChart, MonthlyChart, NetWorthChart } from './Trends'

export function AnalyticsPage() {
  const { t, i18n } = useTranslation()
  const lang = i18n.language
  const [now] = useState(() => Date.now())
  // "month" = financial month: from the start day set in More → Currencies & budget
  const startDay = useSetting('period.startDay')
  const [offset, setOffset] = useState(0)
  const month = addMonths(periodContaining(new Date(now), startDay).start, offset).getTime()
  const allTxs = useTransactions()
  const allAccounts = useAccounts()
  const balances = useBalances(allAccounts, allTxs)
  const { rates } = useRates()
  const allRecurring = useRecurring()
  const allLoans = useLoans()
  const allDebts = useDebts()
  const { items } = useHoldingStates(now)
  const { analyticsAccountId, setAnalyticsAccountId } = usePrefs()

  // one account picked → every block looks only at that account
  const sel = analyticsAccountId
    ? allAccounts.find((a) => a.id === analyticsAccountId && !a.deletedAt)
    : undefined
  const selId = sel?.id
  const txs = useMemo(
    () => (selId ? allTxs.filter((x) => x.accountId === selId || x.toAccountId === selId) : allTxs),
    [allTxs, selId],
  )
  // income / expense of the account itself (a transfer in is not its spending)
  const ownTxs = useMemo(
    () => (selId ? txs.filter((x) => x.accountId === selId) : txs),
    [txs, selId],
  )
  const recurring = useMemo(
    () => (selId ? allRecurring.filter((r) => r.accountId === selId) : allRecurring),
    [allRecurring, selId],
  )
  const loans = useMemo(
    () => (selId ? allLoans.filter((l) => l.accountId === selId) : allLoans),
    [allLoans, selId],
  )
  const debts = useMemo(
    () => (selId ? allDebts.filter((d) => d.accountId === selId) : allDebts),
    [allDebts, selId],
  )
  const accounts = useMemo(
    () => (sel ? [{ ...sel, includeInTotal: true, archived: false }] : allAccounts),
    [sel, allAccounts],
  )
  const total = sel
    ? (convert(balances.get(sel.id) ?? 0, sel.currency, 'UAH', rates) ?? 0)
    : totalIn('UAH', allAccounts, balances, rates).total
  const isCurrent = offset === 0

  const forecast = useMemo(
    () => forecastMonthEnd({ balance: total, txs: ownTxs, recurring, loans, rates, now, startDay }),
    [total, ownTxs, recurring, loans, rates, now, startDay],
  )
  const fop = useFop(now)
  const periodLabel = usePeriodLabel()
  const calData = useMemo(
    () => ({
      recurring,
      loans,
      debts,
      // savings payouts are not tied to one card → only in the "all accounts" view
      payouts: (selId ? [] : items)
        .filter((x) => !x.holding.archived && !x.holding.deletedAt)
        .flatMap(({ holding, state }) =>
          state.events
            .filter((e) => e.kind !== 'capitalization')
            .map((e) => ({
              holdingId: holding.id,
              date: e.date,
              amount: e.amount,
              currency: e.currency,
              title: holding.name,
            })),
        ),
      // ФОП deadlines (taxes still unpaid, declarations) — in the "all accounts" view
      fop:
        fop.s.enabled && !selId
          ? [
              ...fop.plan.obligations
                .filter((o) => o.status !== 'paid')
                .map((o) => ({
                  id: o.id,
                  date: o.due,
                  amount: o.amount - o.paid,
                  title: `${t(`fop.kind.${o.kind}`)} · ${periodLabel(o)}`,
                })),
              ...fop.plan.declarations.map((d) => ({
                id: d.id,
                date: d.due,
                amount: 0,
                title: d.quarter
                  ? t('fop.declQuarter', { period: periodLabel(d) })
                  : t('fop.declYear', { year: d.year }),
              })),
            ]
          : undefined,
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- periodLabel / t follow the language
    [recurring, loans, debts, items, selId, fop],
  )
  const monthEnd = addMonths(month, 1).getTime()
  const locale = dfLocale(lang)
  const sameYear = new Date(month).getFullYear() === new Date(now).getFullYear()
  const label =
    startDay === 1
      ? format(month, 'LLLL yyyy', { locale })
      : `${format(month, 'd MMM', { locale })} – ${format(monthEnd - 86_400_000, sameYear ? 'd MMM' : 'd MMM yyyy', { locale })}`.replace(
          /\./g,
          '',
        )

  const nav = (
    <div className="flex items-center gap-1">
      <button
        type="button"
        aria-label={t('analytics.prevMonth')}
        onClick={() => setOffset((o) => o - 1)}
        className="grid size-11 place-items-center rounded-full hover:bg-surface-2"
      >
        <ChevronLeft size={20} />
      </button>
      <span className={`min-w-32 text-center font-semibold ${startDay === 1 ? 'capitalize' : ''}`}>
        {label}
      </span>
      <button
        type="button"
        aria-label={t('analytics.nextMonth')}
        disabled={isCurrent}
        onClick={() => setOffset((o) => o + 1)}
        className="grid size-11 place-items-center rounded-full hover:bg-surface-2 disabled:opacity-30"
      >
        <ChevronRight size={20} />
      </button>
    </div>
  )

  const switcher = <AccountSwitch value={selId} onChange={setAnalyticsAccountId} />

  if (allTxs.length === 0 && allAccounts.length === 0) {
    return (
      <Page title={t('analytics.title')}>
        <p className="py-16 text-center text-muted">{t('analytics.empty')}</p>
      </Page>
    )
  }

  return (
    <Page title={t('analytics.title')} action={switcher}>
      <div className="grid gap-5 lg:grid-cols-2 [&>*]:min-w-0">
        <div className="flex flex-col gap-5">
          {isCurrent && <ForecastCard f={forecast} />}

          <section>
            <SectionTitle action={nav}>{t('analytics.whereMoney')}</SectionTitle>
            <CategoryBreakdown
              key={selId ?? 'all'}
              txs={ownTxs}
              rates={rates}
              from={month}
              to={monthEnd}
            />
          </section>

          <section>
            <SectionTitle>{t('analytics.calendar')}</SectionTitle>
            <CalendarView month={month} txs={ownTxs} rates={rates} data={calData} now={now} />
          </section>
        </div>

        <div className="flex flex-col gap-5">
          <MonthlyChart
            key={selId ?? 'all'}
            txs={ownTxs}
            rates={rates}
            now={now}
            startDay={startDay}
          />
          <BalanceChart accounts={accounts} total={total} txs={txs} rates={rates} now={now} />
          {!selId && <NetWorthChart />}
        </div>
      </div>
    </Page>
  )
}
