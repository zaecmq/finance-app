import { format, parseISO, subDays } from 'date-fns'
import { useLiveQuery } from 'dexie-react-hooks'
import { Table2 } from 'lucide-react'
import { useMemo, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import type { Account, Transaction } from '../../shared/db/types'
import { db } from '../../shared/db/db'
import { dfLocale } from '../../shared/lib/dates'
import type { RatesToUAH } from '../../shared/lib/rates'
import { usePrefs } from '../../shared/prefs/store'
import { GlassCard } from '../../shared/ui/GlassCard'
import { Segmented } from '../../shared/ui/Segmented'
import { balanceHistory, monthly, type MonthPoint } from './calc'
import { axisProps, compactMoney, gridProps, KeyRow, money, TipBox } from './chartKit'
import { Money, maskText } from '../../shared/ui/Money'

const INCOME = 'var(--chart-income)'
const EXPENSE = 'var(--chart-expense)'
const LINE = 'var(--accent-soft)'

/** Soft rounded column behind the touched month (instead of a flat grey box). */
function MonthHighlight(props: { x?: number; y?: number; width?: number; height?: number }) {
  const { x = 0, y = 0, width = 0, height = 0 } = props
  const w = Math.max(0, width - 4)
  return (
    <g>
      <rect x={x + 2} y={y} width={w} height={height} rx={12} fill="url(#month-hl)" />
      <rect
        x={x + 2.5}
        y={y + 0.5}
        width={Math.max(0, w - 1)}
        height={Math.max(0, height - 1)}
        rx={12}
        fill="none"
        stroke="var(--accent-soft)"
        strokeOpacity={0.35}
      />
    </g>
  )
}

/** Income vs spending per month (one axis, two series, legend + tooltip + table). */
export function MonthlyChart({
  txs,
  rates,
  now,
  startDay = 1,
}: {
  txs: Transaction[]
  rates: RatesToUAH | undefined
  now: number
  startDay?: number
}) {
  const { t, i18n } = useTranslation()
  const lang = i18n.language
  const hide = usePrefs((s) => s.hideAmounts)
  const [range, setRange] = useState<'6' | '12'>('6')
  const count = Number(range) as 6 | 12
  const [table, setTable] = useState(false)
  const [active, setActive] = useState<number | null>(null)
  const data = useMemo(
    () => monthly(txs, rates, count, now, startDay),
    [txs, rates, count, now, startDay],
  )
  const m = (v: number) => <Money>{money(v, lang)}</Money>
  const mon = (ms: number, long = false) =>
    format(ms, long ? 'LLLL yyyy' : 'LLL', { locale: dfLocale(lang) }).replace('.', '')
  const avg =
    data.reduce((s, p) => s + p.expense, 0) /
    Math.max(1, data.filter((p) => p.expense || p.income).length)

  return (
    <GlassCard className="flex flex-col gap-3">
      <div className="flex items-center gap-2">
        <p className="min-w-0 flex-1 font-semibold">{t('analytics.byMonth')}</p>
        <div className="shrink-0">
          <Segmented<'6' | '12'>
            ariaLabel={t('analytics.byMonth')}
            size="sm"
            value={range}
            onChange={setRange}
            options={[
              { value: '6', label: t('analytics.months6') },
              { value: '12', label: t('analytics.months12') },
            ]}
          />
        </div>
      </div>
      <div className="flex gap-4 text-sm">
        <KeyRow color={INCOME} label={t('analytics.incomes')} />
        <KeyRow color={EXPENSE} label={t('analytics.spending')} />
      </div>
      <div className="h-56" role="img" aria-label={t('analytics.byMonth')}>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart
            data={data}
            barGap={3}
            barCategoryGap="24%"
            margin={{ top: 4, right: 0, bottom: 0, left: 0 }}
            onMouseMove={(s) =>
              setActive(s?.activeTooltipIndex != null ? Number(s.activeTooltipIndex) : null)
            }
            onClick={(s) =>
              setActive(s?.activeTooltipIndex != null ? Number(s.activeTooltipIndex) : null)
            }
            onMouseLeave={() => setActive(null)}
          >
            <defs>
              <linearGradient id="month-hl" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="var(--accent-soft)" stopOpacity={0.22} />
                <stop offset="100%" stopColor="var(--accent-soft)" stopOpacity={0.04} />
              </linearGradient>
            </defs>
            <CartesianGrid {...gridProps} />
            <XAxis
              dataKey="month"
              {...axisProps}
              tickFormatter={(v: number) => mon(v)}
              interval={count === 12 ? 1 : 0}
            />
            <YAxis
              {...axisProps}
              width={44}
              tickFormatter={(v: number) => (hide ? '' : compactMoney(v, lang))}
            />
            <Tooltip
              cursor={<MonthHighlight />}
              content={({ active, payload }) => {
                const p = active ? (payload?.[0]?.payload as MonthPoint | undefined) : undefined
                if (!p) return null
                return (
                  <TipBox title={mon(p.month, true)}>
                    <KeyRow color={INCOME} label={t('analytics.incomes')} value={m(p.income)} />
                    <KeyRow color={EXPENSE} label={t('analytics.spending')} value={m(p.expense)} />
                    <span className="mt-1 flex justify-between border-t border-line pt-1">
                      <span className="text-muted">{t('analytics.net')}</span>
                      <span
                        className={`tabular font-semibold ${p.net >= 0 ? 'text-income' : 'text-expense'}`}
                      >
                        {p.net >= 0 ? '+' : '−'}
                        {m(Math.abs(p.net))}
                      </span>
                    </span>
                  </TipBox>
                )
              }}
            />
            <Bar
              dataKey="income"
              fill={INCOME}
              radius={[4, 4, 0, 0]}
              maxBarSize={20}
              isAnimationActive={false}
            >
              {/* the touched month stays bright, the others step back */}
              {data.map((p, i) => (
                <Cell key={p.month} fillOpacity={active === null || active === i ? 1 : 0.3} />
              ))}
            </Bar>
            <Bar
              dataKey="expense"
              fill={EXPENSE}
              radius={[4, 4, 0, 0]}
              maxBarSize={20}
              isAnimationActive={false}
            >
              {data.map((p, i) => (
                <Cell key={p.month} fillOpacity={active === null || active === i ? 1 : 0.3} />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
      <div className="flex items-center justify-between gap-2 text-sm">
        <span className="text-muted">
          {t('analytics.avgSpend', { amount: maskText(hide, money(Math.round(avg), lang)) })}
        </span>
        <button
          type="button"
          onClick={() => setTable((v) => !v)}
          className="flex min-h-10 items-center gap-1.5 rounded-full px-3 font-medium text-lavender hover:bg-surface-2/60"
        >
          <Table2 size={16} aria-hidden />
          {table ? t('analytics.hideTable') : t('analytics.showTable')}
        </button>
      </div>
      {table && (
        <table className="w-full text-sm">
          <thead className="text-muted">
            <tr>
              <th className="py-1 text-left font-normal">{t('analytics.month')}</th>
              <th className="py-1 text-right font-normal">{t('analytics.incomes')}</th>
              <th className="py-1 text-right font-normal">{t('analytics.spending')}</th>
              <th className="py-1 text-right font-normal">{t('analytics.net')}</th>
            </tr>
          </thead>
          <tbody className="tabular">
            {[...data].reverse().map((p) => (
              <tr key={p.month} className="border-t border-line">
                <td className="py-1.5 capitalize">{mon(p.month, true)}</td>
                <td className="py-1.5 text-right">{m(p.income)}</td>
                <td className="py-1.5 text-right">{m(p.expense)}</td>
                <td className={`py-1.5 text-right ${p.net >= 0 ? 'text-income' : 'text-expense'}`}>
                  {m(p.net)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </GlassCard>
  )
}

/** One line over time, with a crosshair tooltip and the latest value as the headline. */
function LineCard({
  title,
  points,
  headline,
  sub,
  control,
}: {
  title: string
  points: { date: number; value: number }[]
  headline?: string
  sub?: string
  control?: ReactNode
}) {
  const { i18n } = useTranslation()
  const lang = i18n.language
  const hide = usePrefs((s) => s.hideAmounts)
  const day = (ms: number, long = false) =>
    format(ms, long ? 'd MMMM yyyy' : 'd MMM', { locale: dfLocale(lang) })
  const values = points.map((p) => p.value)
  const min = Math.min(...values)
  const max = Math.max(...values)
  const pad = Math.max(1, (max - min) * 0.1)
  return (
    <GlassCard className="flex flex-col gap-3">
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <p className="font-semibold">{title}</p>
          {headline && (
            <p className="tabular text-2xl font-bold">
              <Money>{headline}</Money>
            </p>
          )}
          {sub && <p className="text-sm text-muted">{sub}</p>}
        </div>
        {control && <div className="shrink-0">{control}</div>}
      </div>
      <div className="h-48" role="img" aria-label={title}>
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={points} margin={{ top: 4, right: 4, bottom: 0, left: 0 }}>
            <defs>
              <linearGradient id={`fill-${title.length}`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={LINE} stopOpacity={0.18} />
                <stop offset="100%" stopColor={LINE} stopOpacity={0} />
              </linearGradient>
            </defs>
            <CartesianGrid {...gridProps} />
            <XAxis
              dataKey="date"
              {...axisProps}
              tickFormatter={(v: number) => day(v)}
              minTickGap={28}
            />
            <YAxis
              {...axisProps}
              width={44}
              domain={[Math.floor(min - pad), Math.ceil(max + pad)]}
              tickFormatter={(v: number) => (hide ? '' : compactMoney(v, lang))}
            />
            <Tooltip
              cursor={{ stroke: 'var(--muted)', strokeWidth: 1 }}
              content={({ active, payload }) => {
                const p = active
                  ? (payload?.[0]?.payload as { date: number; value: number } | undefined)
                  : undefined
                if (!p) return null
                return (
                  <TipBox title={day(p.date, true)}>
                    <Money className="tabular font-semibold">{money(p.value, lang)}</Money>
                  </TipBox>
                )
              }}
            />
            <Area
              type="monotone"
              dataKey="value"
              stroke={LINE}
              strokeWidth={2}
              fill={`url(#fill-${title.length})`}
              dot={false}
              activeDot={{ r: 5, stroke: 'var(--surface)', strokeWidth: 2, fill: LINE }}
              isAnimationActive={false}
            />
          </AreaChart>
        </ResponsiveContainer>
      </div>
    </GlassCard>
  )
}

/** Total on the accounts, day by day (rebuilt backwards from today's balance). */
export function BalanceChart({
  accounts,
  total,
  txs,
  rates,
  now,
}: {
  accounts: Account[]
  total: number
  txs: Transaction[]
  rates: RatesToUAH | undefined
  now: number
}) {
  const { t, i18n } = useTranslation()
  const hide = usePrefs((s) => s.hideAmounts)
  const [range, setRange] = useState<'30' | '90' | '365'>('30')
  const days = Number(range)
  const points = useMemo(
    () => balanceHistory(accounts, total, txs, rates, subDays(now, days).getTime(), now),
    [accounts, total, txs, rates, now, days],
  )
  const first = points[0]?.value ?? 0
  const diff = total - first
  return (
    <LineCard
      title={t('analytics.balance')}
      points={points}
      headline={money(total, i18n.language)}
      sub={t(diff >= 0 ? 'analytics.balanceUp' : 'analytics.balanceDown', {
        amount: maskText(hide, money(Math.abs(diff), i18n.language)),
        days,
      })}
      control={
        <Segmented<'30' | '90' | '365'>
          ariaLabel={t('analytics.balance')}
          size="sm"
          value={range}
          onChange={setRange}
          options={[
            { value: '30', label: t('analytics.d30') },
            { value: '90', label: t('analytics.d90') },
            { value: '365', label: t('analytics.d365') },
          ]}
        />
      }
    />
  )
}

/** Net worth from the daily snapshots (accounts + savings − loans and debts). */
export function NetWorthChart() {
  const { t, i18n } = useTranslation()
  const hide = usePrefs((s) => s.hideAmounts)
  const snaps = useLiveQuery(() => db.snapshots.orderBy('date').toArray()) ?? []
  if (snaps.length < 2) return null
  const points = snaps.map((s) => ({ date: parseISO(s.date).getTime(), value: s.netWorth }))
  const last = points[points.length - 1]!.value
  const diff = last - points[0]!.value
  return (
    <LineCard
      title={t('analytics.netWorth')}
      points={points}
      headline={money(last, i18n.language)}
      sub={t(diff >= 0 ? 'analytics.nwUp' : 'analytics.nwDown', {
        amount: maskText(hide, money(Math.abs(diff), i18n.language)),
        date: format(points[0]!.date, 'd MMM', { locale: dfLocale(i18n.language) }),
      })}
    />
  )
}
