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
import { useRates } from '../rates/useRates'
import { computeInsights } from './insights'
import { Money } from '../../shared/ui/Money'

/** Small tile in the 2-column grid. */
function Tile({
  icon: Icon,
  title,
  children,
  onClick,
  tone = 'accent',
  wide,
}: {
  icon: LucideIcon
  title: string
  children: ReactNode
  onClick?: () => void
  tone?: 'accent' | 'income' | 'expense'
  wide?: boolean
}) {
  const toneCls = {
    accent: 'text-lavender bg-accent/15',
    income: 'text-income bg-income/15',
    expense: 'text-expense bg-expense/15',
  }[tone]
  const Tag = onClick ? 'button' : 'div'
  return (
    <Tag
      {...(onClick ? { type: 'button' as const, onClick } : {})}
      className={`glass flex min-w-0 flex-col gap-1.5 rounded-3xl p-3.5 text-left ${wide ? 'col-span-2' : ''}`}
    >
      <span className="flex min-w-0 items-center gap-2 text-xs font-medium text-muted">
        <span className={`grid size-7 shrink-0 place-items-center rounded-lg ${toneCls}`}>
          <Icon size={14} aria-hidden />
        </span>
        <span className="truncate">{title}</span>
      </span>
      {children}
    </Tag>
  )
}

/** This month at a glance: everything visible at once, no sideways scrolling. */
export function InsightsCarousel({ accountId }: { accountId?: string } = {}) {
  const { t, i18n } = useTranslation()
  const lang = i18n.language
  const navigate = useNavigate()
  const allTxs = useTransactions()
  // one account selected on Home → only its own operations count
  const txs = useMemo(
    () => (accountId ? allTxs.filter((tx) => tx.accountId === accountId) : allTxs),
    [allTxs, accountId],
  )
  const categories = useCategories()
  const catName = useCategoryName()
  const { rates } = useRates()
  const startDay = useSetting('period.startDay')
  const editTx = useTxSheet((s) => s.edit)

  // "now" is fixed when the screen opens; that's precise enough for monthly stats
  const [now] = useState(() => new Date())
  const period = useMemo(() => periodContaining(now, startDay), [now, startDay])
  const r = useMemo(
    () => computeInsights(txs, categories, rates, period, now),
    [txs, categories, rates, period, now],
  )
  const cats = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories])

  const fmt = (v: number) => formatMoney(v, 'UAH', { lang, compactZeroFraction: true })
  const m = (...a: Parameters<typeof fmt>) => <Money>{fmt(...a)}</Money>
  const periodLink = `/transactions?type=expense&from=${period.start.getTime()}&to=${period.end.getTime()}${accountId ? `&account=${accountId}` : ''}`

  if (r.count === 0) {
    return <div className="glass rounded-3xl p-4 text-sm text-muted">{t('insights.empty')}</div>
  }

  const diff = r.spentPrev ? (r.spent - r.spentPrev) / r.spentPrev : null
  const value = 'tabular text-lg font-bold tracking-tight'
  const tiles: ReactNode[] = []

  if (r.biggest)
    tiles.push(
      <Tile
        key="big"
        icon={Trophy}
        title={t('insights.biggest')}
        tone="expense"
        onClick={() => editTx(r.biggest!.id)}
      >
        <span className={value}>{m(r.biggestUAH)}</span>
        <span className="truncate text-xs text-muted">
          {catName(r.biggest.categoryId ? cats.get(r.biggest.categoryId) : undefined)} ·{' '}
          {format(r.biggest.date, 'd MMM', { locale: dfLocale(lang) })}
        </span>
      </Tile>,
    )
  if (r.weekdayAvg > 0 || r.weekendAvg > 0)
    tiles.push(
      <Tile key="wk" icon={PartyPopper} title={t('insights.weekend')}>
        <span className={value}>
          {r.weekdayAvg > 0 && r.weekendAvg > 0
            ? `×${(r.weekendAvg / r.weekdayAvg).toLocaleString(lang, { maximumFractionDigits: 1 })}`
            : m(r.weekendAvg || r.weekdayAvg)}
        </span>
        <span className="tabular truncate text-xs text-muted">
          {m(Math.round(r.weekendAvg / 100) * 100)} / {m(Math.round(r.weekdayAvg / 100) * 100)}{' '}
          {t('insights.perDayShort')}
        </span>
      </Tile>,
    )
  if (r.cashback > 0)
    tiles.push(
      <Tile
        key="cb"
        icon={BadgePercent}
        title={t('insights.cashbackShort')}
        tone="income"
        onClick={() => navigate('/cashback')}
      >
        <span className={`${value} text-income`}>+{m(r.cashback)}</span>
        <span className="truncate text-xs text-muted">{t('insights.thisMonth')}</span>
      </Tile>,
    )
  if (r.growth)
    tiles.push(
      <Tile key="gr" icon={TrendingUp} title={t('insights.growth')} tone="expense">
        <span className="flex min-w-0 items-baseline gap-1.5">
          <span className="truncate text-base font-bold">
            {catName(r.growth.categoryId ? cats.get(r.growth.categoryId) : undefined)}
          </span>
          <span className="tabular shrink-0 text-sm font-semibold text-expense">
            +{Math.round(r.growth.pct * 100)}%
          </span>
        </span>
        <span className="tabular truncate text-xs text-muted">
          {m(r.growth.previous)} → {m(r.growth.current)}
        </span>
      </Tile>,
    )
  else if (r.spentPrev > 0)
    tiles.push(
      <Tile key="gr" icon={TrendingDown} title={t('insights.growth')} tone="income">
        <span className="text-sm font-semibold">{t('insights.noGrowth')}</span>
      </Tile>,
    )
  // an odd last tile takes the whole row
  const grid = tiles.map((tile, i) =>
    i === tiles.length - 1 && tiles.length % 2 === 1 ? (
      <div key={`w${i}`} className="col-span-2 grid">
        {tile}
      </div>
    ) : (
      tile
    ),
  )

  const topTotal = r.top.reduce((s, x) => s + x.sum, 0)

  return (
    <div className="flex flex-col gap-3">
      {/* this month at a glance */}
      <button
        type="button"
        onClick={() => navigate(periodLink)}
        className="glass flex flex-col gap-3 rounded-3xl p-4 text-left"
      >
        <span className="flex items-center gap-2">
          <span className="grid size-8 place-items-center rounded-xl bg-accent/15 text-lavender">
            <CalendarRange size={16} aria-hidden />
          </span>
          <span className="min-w-0 flex-1 truncate text-[13px] font-medium text-muted">
            {t('insights.spentPeriod')}
          </span>
          {diff !== null && (
            <span
              className={`tabular shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold ${diff > 0 ? 'bg-expense/15 text-expense' : 'bg-income/15 text-income'}`}
            >
              {diff > 0 ? '+' : ''}
              {Math.round(diff * 100)}% {t('insights.vsPrevShort')}
            </span>
          )}
        </span>
        <span className="tabular text-3xl font-bold tracking-tight">{m(r.spent)}</span>
        <span className="grid grid-cols-2 gap-3 border-t border-line pt-3">
          <span className="flex flex-col">
            <span className="flex items-center gap-1.5 text-xs text-muted">
              <Gauge size={13} aria-hidden />
              {t('insights.avgDay')}
            </span>
            <span className="tabular font-semibold">{m(r.avgPerDay)}</span>
          </span>
          <span className="flex flex-col">
            <span className="text-xs text-muted">{t('insights.projected')}</span>
            <span className="tabular font-semibold">{m(r.projected)}</span>
          </span>
        </span>
      </button>

      {grid.length > 0 && <div className="grid grid-cols-2 gap-3">{grid}</div>}

      {r.top.length > 0 && (
        <div className="glass flex flex-col gap-3 rounded-3xl p-4">
          <span className="flex items-center gap-2 text-[13px] font-medium text-muted">
            <span className="grid size-8 place-items-center rounded-xl bg-accent/15 text-lavender">
              <Flame size={16} aria-hidden />
            </span>
            {t('insights.top')}
          </span>
          {/* one segmented bar: share of each top category */}
          <span className="flex h-2.5 gap-0.5 overflow-hidden rounded-full bg-surface-2">
            {r.top.map((x) => (
              <span
                key={x.categoryId ?? 'none'}
                className="h-full first:rounded-l-full last:rounded-r-full"
                style={{
                  width: `${(x.sum / Math.max(1, topTotal)) * 100}%`,
                  background:
                    (x.categoryId ? cats.get(x.categoryId)?.color : undefined) ?? 'var(--accent)',
                }}
              />
            ))}
          </span>
          <span className="flex flex-col gap-1.5">
            {r.top.map((x) => {
              const c = x.categoryId ? cats.get(x.categoryId) : undefined
              return (
                <span key={x.categoryId ?? 'none'} className="flex items-center gap-2 text-sm">
                  <span
                    className="size-2.5 shrink-0 rounded-full"
                    style={{ background: c?.color ?? 'var(--accent)' }}
                  />
                  <span className="min-w-0 flex-1 truncate">{catName(c)}</span>
                  <span className="tabular text-xs text-muted">{Math.round(x.share * 100)}%</span>
                  <span className="tabular w-24 shrink-0 text-right font-medium">{m(x.sum)}</span>
                </span>
              )
            })}
          </span>
        </div>
      )}
    </div>
  )
}
