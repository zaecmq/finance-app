import { addMonths, format, isSameMonth, startOfMonth } from 'date-fns'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useAccounts, useBalances, useTransactions } from '../../shared/data/hooks'
import { dfLocale } from '../../shared/lib/dates'
import { SectionTitle } from '../../shared/ui/GlassCard'
import { Page } from '../../shared/ui/Page'
import { totalIn } from '../accounts/balances'
import { useDebts, useLoans, useRecurring } from '../payments/hooks'
import { useRates } from '../rates/useRates'
import { useHoldingStates } from '../savings/hooks'
import { forecastMonthEnd } from './calc'
import { CalendarView } from './CalendarView'
import { CategoryBreakdown } from './CategoryBreakdown'
import { ForecastCard } from './ForecastCard'
import { BalanceChart, MonthlyChart, NetWorthChart } from './Trends'

export function AnalyticsPage() {
  const { t, i18n } = useTranslation()
  const lang = i18n.language
  const [now] = useState(() => Date.now())
  const [month, setMonth] = useState(() => startOfMonth(now).getTime())
  const txs = useTransactions()
  const accounts = useAccounts()
  const balances = useBalances(accounts, txs)
  const { rates } = useRates()
  const recurring = useRecurring()
  const loans = useLoans()
  const debts = useDebts()
  const { items } = useHoldingStates(now)
  const total = totalIn('UAH', accounts, balances, rates).total
  const isCurrent = isSameMonth(month, now)

  const forecast = useMemo(
    () => forecastMonthEnd({ balance: total, txs, recurring, loans, rates, now }),
    [total, txs, recurring, loans, rates, now],
  )
  const calData = useMemo(
    () => ({
      recurring,
      loans,
      debts,
      payouts: items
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
    }),
    [recurring, loans, debts, items],
  )
  const monthEnd = addMonths(month, 1).getTime()
  const label = format(month, 'LLLL yyyy', { locale: dfLocale(lang) })

  const nav = (
    <div className="flex items-center gap-1">
      <button
        type="button"
        aria-label={t('analytics.prevMonth')}
        onClick={() => setMonth((m) => addMonths(m, -1).getTime())}
        className="grid size-11 place-items-center rounded-full hover:bg-surface-2"
      >
        <ChevronLeft size={20} />
      </button>
      <span className="min-w-32 text-center font-semibold capitalize">{label}</span>
      <button
        type="button"
        aria-label={t('analytics.nextMonth')}
        disabled={isCurrent}
        onClick={() => setMonth((m) => addMonths(m, 1).getTime())}
        className="grid size-11 place-items-center rounded-full hover:bg-surface-2 disabled:opacity-30"
      >
        <ChevronRight size={20} />
      </button>
    </div>
  )

  if (txs.length === 0 && accounts.length === 0) {
    return (
      <Page title={t('analytics.title')}>
        <p className="py-16 text-center text-muted">{t('analytics.empty')}</p>
      </Page>
    )
  }

  return (
    <Page title={t('analytics.title')}>
      <div className="grid gap-5 lg:grid-cols-2 [&>*]:min-w-0">
        <div className="flex flex-col gap-5">
          {isCurrent && <ForecastCard f={forecast} />}

          <section>
            <SectionTitle action={nav}>{t('analytics.whereMoney')}</SectionTitle>
            <CategoryBreakdown txs={txs} rates={rates} from={month} to={monthEnd} />
          </section>

          <section>
            <SectionTitle>{t('analytics.calendar')}</SectionTitle>
            <CalendarView month={month} txs={txs} rates={rates} data={calData} now={now} />
          </section>
        </div>

        <div className="flex flex-col gap-5">
          <MonthlyChart txs={txs} rates={rates} now={now} />
          <BalanceChart accounts={accounts} total={total} txs={txs} rates={rates} now={now} />
          <NetWorthChart />
        </div>
      </div>
    </Page>
  )
}
