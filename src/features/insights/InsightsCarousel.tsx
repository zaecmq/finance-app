import { format } from 'date-fns'
import {
  BadgePercent,
  CalendarRange,
  Flame,
  Gauge,
  PartyPopper,
  TrendingDown,
  TrendingUp,
  Trophy,
  type LucideIcon,
} from 'lucide-react'
import { useMemo, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router-dom'
import { useTxSheet } from '../../app/nav'
import { useCategories, useCategoryName, useTransactions } from '../../shared/data/hooks'
import { useSetting } from '../../shared/db/settings'
import { dfLocale } from '../../shared/lib/dates'
import { formatMoney } from '../../shared/lib/money'
import { periodContaining } from '../../shared/lib/period'
import { usePrefs } from '../../shared/prefs/store'
import { useRates } from '../rates/useRates'
import { computeInsights } from './insights'

function Card({
  icon: Icon,
  title,
  children,
  onClick,
  tone = 'accent',
}: {
  icon: LucideIcon
  title: string
  children: ReactNode
  onClick?: () => void
  tone?: 'accent' | 'income' | 'expense'
}) {
  const toneCls = {
    accent: 'text-lavender bg-accent/15',
    income: 'text-income bg-income/15',
    expense: 'text-expense bg-expense/15',
  }[tone]
  return (
    <button
      type="button"
      onClick={onClick}
      className="glass flex w-[min(78vw,270px)] shrink-0 snap-start flex-col gap-2 rounded-3xl p-4 text-left lg:w-auto"
    >
      <span className="flex items-center gap-2 text-[13px] font-medium text-muted">
        <span className={`grid size-8 place-items-center rounded-xl ${toneCls}`}>
          <Icon size={16} aria-hidden />
        </span>
        {title}
      </span>
      {children}
    </button>
  )
}

export function InsightsCarousel() {
  const { t, i18n } = useTranslation()
  const lang = i18n.language
  const navigate = useNavigate()
  const txs = useTransactions()
  const categories = useCategories()
  const catName = useCategoryName()
  const { rates } = useRates()
  const startDay = useSetting('period.startDay')
  const hide = usePrefs((s) => s.hideAmounts)
  const editTx = useTxSheet((s) => s.edit)

  // "now" is fixed when the screen opens; that's precise enough for monthly stats
  const [now] = useState(() => new Date())
  const period = useMemo(() => periodContaining(now, startDay), [now, startDay])
  const r = useMemo(
    () => computeInsights(txs, categories, rates, period, now),
    [txs, categories, rates, period, now],
  )
  const cats = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories])

  const m = (v: number) =>
    hide ? '••••' : formatMoney(v, 'UAH', { lang, compactZeroFraction: true })
  const big = 'tabular text-2xl font-bold tracking-tight'
  const periodLink = `/transactions?type=expense&from=${period.start.getTime()}&to=${period.end.getTime()}`

  if (r.count === 0) {
    return <div className="glass rounded-3xl p-4 text-sm text-muted">{t('insights.empty')}</div>
  }

  const diff = r.spentPrev ? (r.spent - r.spentPrev) / r.spentPrev : null

  return (
    <div className="-mx-4 flex items-start snap-x snap-mandatory gap-3 overflow-x-auto px-4 pb-1 sm:-mx-6 sm:px-6 lg:mx-0 lg:grid lg:grid-cols-3 lg:items-stretch lg:overflow-visible lg:px-0">
      <Card
        icon={CalendarRange}
        title={t('insights.spentPeriod')}
        onClick={() => navigate(periodLink)}
      >
        <span className={big}>{m(r.spent)}</span>
        <span className="text-sm text-muted">
          {diff !== null && (
            <span className={diff > 0 ? 'text-expense' : 'text-income'}>
              {diff > 0 ? '+' : ''}
              {Math.round(diff * 100)}%{' '}
            </span>
          )}
          {diff !== null ? t('insights.vsPrev') : t('insights.forecast', { value: m(r.projected) })}
        </span>
      </Card>

      {r.cashback > 0 && (
        <Card icon={BadgePercent} title={t('insights.cashback')} tone="income">
          <span className={`${big} text-income`}>+{m(r.cashback)}</span>
          <span className="text-sm text-muted">{t('insights.cashbackHint')}</span>
        </Card>
      )}

      <Card icon={Gauge} title={t('insights.avgDay')}>
        <span className={big}>{m(r.avgPerDay)}</span>
        <span className="text-sm text-muted">
          {t('insights.forecast', { value: m(r.projected) })}
        </span>
      </Card>

      {r.biggest && (
        <Card
          icon={Trophy}
          title={t('insights.biggest')}
          tone="expense"
          onClick={() => editTx(r.biggest!.id)}
        >
          <span className={big}>{m(r.biggestUAH)}</span>
          <span className="truncate text-sm text-muted">
            {catName(r.biggest.categoryId ? cats.get(r.biggest.categoryId) : undefined)}
            {r.biggest.note ? ` · ${r.biggest.note}` : ''} ·{' '}
            {format(r.biggest.date, 'd MMM', { locale: dfLocale(lang) })}
          </span>
        </Card>
      )}

      <Card icon={Flame} title={t('insights.top')}>
        <span className="flex flex-col gap-2">
          {r.top.map((x) => {
            const c = x.categoryId ? cats.get(x.categoryId) : undefined
            return (
              <span key={x.categoryId ?? 'none'} className="flex flex-col gap-1">
                <span className="flex justify-between gap-2 text-sm">
                  <span className="truncate">{catName(c)}</span>
                  <span className="tabular shrink-0 font-medium">{m(x.sum)}</span>
                </span>
                <span className="h-1.5 overflow-hidden rounded-full bg-surface-2">
                  <span
                    className="block h-full rounded-full"
                    style={{
                      width: `${Math.max(4, x.share * 100)}%`,
                      background: c?.color ?? 'var(--accent)',
                    }}
                  />
                </span>
              </span>
            )
          })}
        </span>
      </Card>

      <Card icon={PartyPopper} title={t('insights.weekend')}>
        <span className="flex items-end justify-between gap-3">
          <span>
            <span className="block text-xs text-muted">{t('insights.weekendDay')}</span>
            <span className="tabular text-xl font-bold">{m(r.weekendAvg)}</span>
          </span>
          <span className="text-right">
            <span className="block text-xs text-muted">{t('insights.weekdayDay')}</span>
            <span className="tabular text-xl font-bold">{m(r.weekdayAvg)}</span>
          </span>
        </span>
        {r.weekdayAvg > 0 && r.weekendAvg > 0 && (
          <span className="text-sm text-muted">
            {r.weekendAvg >= r.weekdayAvg
              ? t('insights.weekendMore', {
                  x: (r.weekendAvg / r.weekdayAvg).toLocaleString(lang, {
                    maximumFractionDigits: 1,
                  }),
                })
              : t('insights.weekendLess')}
          </span>
        )}
      </Card>

      {r.growth ? (
        <Card icon={TrendingUp} title={t('insights.growth')} tone="expense">
          <span className="truncate text-xl font-bold tracking-tight">
            {catName(r.growth.categoryId ? cats.get(r.growth.categoryId) : undefined)}{' '}
            <span className="text-expense">+{Math.round(r.growth.pct * 100)}%</span>
          </span>
          <span className="text-sm text-muted">
            {m(r.growth.previous)} → {m(r.growth.current)}
          </span>
        </Card>
      ) : (
        r.spentPrev > 0 && (
          <Card icon={TrendingDown} title={t('insights.growth')} tone="income">
            <span className="text-base font-semibold">{t('insights.noGrowth')}</span>
          </Card>
        )
      )}
    </div>
  )
}
