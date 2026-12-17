import { format, getISODay, isSameDay, startOfDay } from 'date-fns'
import { ArrowDownLeft, ArrowUpRight, Briefcase, HandCoins, PiggyBank } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useTxSheet } from '../../app/nav'
import { useAccounts, useCategories, useCategoryName } from '../../shared/data/hooks'
import type { Transaction } from '../../shared/db/types'
import { dfLocale } from '../../shared/lib/dates'
import { formatMoney } from '../../shared/lib/money'
import type { RatesToUAH } from '../../shared/lib/rates'
import { countsInStats } from '../../shared/lib/tx'
import { usePrefs } from '../../shared/prefs/store'
import { IconBadge } from '../../shared/ui/Field'
import { GlassCard } from '../../shared/ui/GlassCard'
import { usePaymentSheets } from '../payments/store'
import { calendarMonth, type PlanItem } from './calc'
import { compactMoney } from './chartKit'
import { Money } from '../../shared/ui/Money'

const DOT: Record<PlanItem['kind'], string> = {
  recurring: 'var(--accent-soft)',
  loan: '#94A3B8',
  debt: '#F59E0B',
  savings: 'var(--chart-income)',
  fop: '#0EA5E9',
}

/** Month grid: spent per day + dots for planned payments; tap a day to see what's in it. */
export function CalendarView({
  month,
  txs,
  rates,
  data,
  now,
}: {
  month: number
  txs: Transaction[]
  rates: RatesToUAH | undefined
  data: Omit<Parameters<typeof calendarMonth>[0], 'month' | 'txs' | 'rates' | 'now'>
  now: number
}) {
  const { t, i18n } = useTranslation()
  const lang = i18n.language
  const hide = usePrefs((s) => s.hideAmounts)
  const days = useMemo(
    () => calendarMonth({ month, txs, rates, now, ...data }),
    [month, txs, rates, now, data],
  )
  const [picked, setPicked] = useState<number | null>(null)
  const sel =
    days.find((d) => picked !== null && isSameDay(d.date, picked)) ??
    days.find((d) => isSameDay(d.date, now)) ??
    null
  const lead = getISODay(days[0]!.date) - 1 // Monday first
  const weekdays = Array.from({ length: 7 }, (_, i) =>
    format(new Date(2024, 0, 1 + i), 'EEEEEE', { locale: dfLocale(lang) }),
  )
  const maxSpend = Math.max(1, ...days.map((d) => d.expense))
  const today = startOfDay(now).getTime()

  return (
    <GlassCard className="flex flex-col gap-3">
      <div className="grid grid-cols-7 gap-1 text-center text-xs text-muted">
        {weekdays.map((w) => (
          <span key={w} className="py-1 capitalize">
            {w}
          </span>
        ))}
        {Array.from({ length: lead }, (_, i) => (
          <span key={`e${i}`} />
        ))}
        {days.map((d) => {
          const isToday = d.date === today
          const isSel = sel?.date === d.date
          const intensity = d.expense / maxSpend
          return (
            <button
              key={d.date}
              type="button"
              onClick={() => setPicked(d.date)}
              aria-label={format(d.date, 'd MMMM', { locale: dfLocale(lang) })}
              aria-pressed={isSel}
              className={`relative flex min-h-14 flex-col items-center gap-0.5 rounded-xl px-0.5 pt-1.5 pb-1 transition-colors ${
                isSel ? 'bg-accent/20 ring-1 ring-accent/60' : 'hover:bg-surface-2/60'
              }`}
              style={
                !isSel && d.expense
                  ? {
                      background: `color-mix(in oklab, var(--chart-expense) ${Math.round(6 + intensity * 22)}%, transparent)`,
                    }
                  : undefined
              }
            >
              <span
                className={`grid size-6 place-items-center rounded-full text-[13px] ${isToday ? 'bg-accent font-bold text-white' : 'text-text'}`}
              >
                {new Date(d.date).getDate()}
              </span>
              <span className="tabular h-3.5 text-[10px] leading-none text-muted">
                {d.expense && !hide ? compactMoney(d.expense, lang) : ''}
              </span>
              <span className="flex h-1.5 gap-0.5">
                {[...new Set(d.plans.map((p) => p.kind))].slice(0, 3).map((k) => (
                  <span key={k} className="size-1.5 rounded-full" style={{ background: DOT[k] }} />
                ))}
              </span>
            </button>
          )
        })}
      </div>
      <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">
        <span className="flex items-center gap-1.5">
          <span className="size-2 rounded-full" style={{ background: DOT.recurring }} />
          {t('analytics.cal.regular')}
        </span>
        <span className="flex items-center gap-1.5">
          <span className="size-2 rounded-full" style={{ background: DOT.loan }} />
          {t('analytics.cal.loans')}
        </span>
        <span className="flex items-center gap-1.5">
          <span className="size-2 rounded-full" style={{ background: DOT.savings }} />
          {t('analytics.cal.savings')}
        </span>
        <span className="flex items-center gap-1.5">
          <span className="size-2 rounded-full" style={{ background: DOT.debt }} />
          {t('analytics.cal.debts')}
        </span>
        {!!data.fop?.length && (
          <span className="flex items-center gap-1.5">
            <span className="size-2 rounded-full" style={{ background: DOT.fop }} />
            {t('fop.calendar')}
          </span>
        )}
      </div>
      {sel && <DayDetails day={sel} txs={txs} />}
    </GlassCard>
  )
}

function DayDetails({
  day,
  txs,
}: {
  day: ReturnType<typeof calendarMonth>[number]
  txs: Transaction[]
}) {
  const { t, i18n } = useTranslation()
  const lang = i18n.language
  const edit = useTxSheet((s) => s.edit)
  const sheets = usePaymentSheets()
  const navigate = useNavigate()
  const categories = useCategories()
  const accounts = useAccounts()
  const catName = useCategoryName()
  const cats = new Map(categories.map((c) => [c.id, c]))
  const accs = new Map(accounts.map((a) => [a.id, a]))
  const fmt = (v: number, cur: string) => formatMoney(v, cur, { lang, compactZeroFraction: true })
  const m = (...a: Parameters<typeof fmt>) => <Money>{fmt(...a)}</Money>
  const list = txs
    .filter((x) => !x.deletedAt && isSameDay(x.date, day.date))
    .sort((a, b) => b.date - a.date)

  return (
    <div className="flex flex-col gap-1 border-t border-line pt-3">
      <p className="px-1 text-sm font-semibold capitalize">
        {format(day.date, 'EEEE, d MMMM', { locale: dfLocale(lang) })}
      </p>
      {list.length === 0 && day.plans.length === 0 && (
        <p className="px-1 py-2 text-sm text-muted">{t('analytics.cal.empty')}</p>
      )}
      {list.map((x) => {
        const c = x.categoryId ? cats.get(x.categoryId) : undefined
        const title =
          x.type === 'transfer'
            ? t('actions.transfer')
            : x.debtId
              ? t(x.type === 'expense' ? 'debts.txOut' : 'debts.txIn')
              : catName(c)
        return (
          <button
            key={x.id}
            type="button"
            onClick={() => edit(x.id)}
            className="flex min-h-12 items-center gap-3 rounded-2xl px-1 text-left hover:bg-surface-2/50"
          >
            <IconBadge
              icon={c?.icon ?? 'circle-ellipsis'}
              color={c?.color ?? '#94A3B8'}
              size={34}
            />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-medium">{title}</span>
              <span className="block truncate text-xs text-muted">
                {[accs.get(x.accountId)?.name, x.note].filter(Boolean).join(' · ')}
              </span>
            </span>
            <span
              className={`tabular text-sm font-semibold ${x.type === 'income' && countsInStats(x) ? 'text-income' : ''}`}
            >
              {x.type === 'expense' ? '−' : x.type === 'income' ? '+' : ''}
              {m(x.amount, x.currency)}
            </span>
          </button>
        )
      })}
      {day.plans.length > 0 && (
        <p className="mt-1 px-1 text-xs font-medium tracking-wide text-muted uppercase">
          {t('analytics.cal.planned')}
        </p>
      )}
      {day.plans.map((p, i) => {
        const income = (p.kind === 'recurring' || p.kind === 'debt') && p.income
        const icon =
          p.kind === 'recurring' || p.kind === 'loan' ? (
            <IconBadge icon={p.icon} color={p.color} size={34} />
          ) : p.kind === 'debt' ? (
            <IconBadge icon={HandCoins} color="#F59E0B" size={34} />
          ) : p.kind === 'fop' ? (
            <IconBadge icon={Briefcase} color={DOT.fop} size={34} />
          ) : (
            <IconBadge icon={PiggyBank} color="#00a888" size={34} />
          )
        const sub =
          p.kind === 'recurring'
            ? t('analytics.cal.regularOne')
            : p.kind === 'loan'
              ? t('analytics.cal.loanOne', { n: p.n })
              : p.kind === 'debt'
                ? income
                  ? t('upcoming.waitDebt')
                  : t('upcoming.returnDebt')
                : p.kind === 'fop'
                  ? p.amount
                    ? t('fop.calendarSub')
                    : t('fop.calendarDecl')
                  : t('analytics.cal.payout')
        const open = () => {
          if (p.kind === 'recurring') sheets.editRecurring(p.id)
          else if (p.kind === 'loan') sheets.openLoan(p.id)
          else if (p.kind === 'debt') sheets.openDebt(p.id)
          else if (p.kind === 'fop') navigate('/fop')
        }
        return (
          <button
            key={`${p.kind}-${p.id}-${i}`}
            type="button"
            onClick={open}
            className="flex min-h-12 items-center gap-3 rounded-2xl border border-dashed border-line px-1 text-left hover:bg-surface-2/50"
          >
            {icon}
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-medium">{p.title}</span>
              <span className="block truncate text-xs text-muted">{sub}</span>
            </span>
            <span
              className={`tabular flex items-center gap-1 text-sm font-semibold ${income || p.kind === 'savings' ? 'text-income' : ''}`}
            >
              {income || p.kind === 'savings' ? (
                <ArrowDownLeft size={14} aria-hidden />
              ) : (
                <ArrowUpRight size={14} aria-hidden />
              )}
              {p.kind === 'fop' && !p.amount ? '' : m(p.amount, p.currency)}
            </span>
          </button>
        )
      })}
    </div>
  )
}
