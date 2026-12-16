import { format } from 'date-fns'
import { CalendarClock, HandCoins, Landmark, Plus, Repeat } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useSearchParams } from 'react-router-dom'
import { dfLocale } from '../../shared/lib/dates'
import { formatMoney } from '../../shared/lib/money'
import { usePrefs } from '../../shared/prefs/store'
import { IconBadge } from '../../shared/ui/Field'
import { GlassCard, SectionTitle } from '../../shared/ui/GlassCard'
import { Page } from '../../shared/ui/Page'
import { Segmented } from '../../shared/ui/Segmented'
import { convert } from '../../shared/lib/rates'
import { useRates } from '../rates/useRates'
import { debtLeft, liabilities, loanState, monthlyTotals, nextOccurrence, upcoming } from './calc'
import { useDebts, useLoans, useRecurring } from './hooks'
import { usePaymentSheets } from './store'
import { everyLabel } from './labels'
import { UpcomingList, useRelDay } from './UpcomingList'
import { WhoOwesWhom } from './SettleSheet'
import { Money, maskText } from '../../shared/ui/Money'

type Tab = 'regular' | 'loans' | 'debts'

const addBtn =
  'flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl border border-dashed border-line text-sm font-medium text-lavender hover:bg-surface-2/40'

export function PaymentsPage() {
  const { t, i18n } = useTranslation()
  const lang = i18n.language
  const [params, setParams] = useSearchParams()
  const tab = (params.get('tab') as Tab) || 'regular'
  const setTab = (v: Tab) => setParams({ tab: v }, { replace: true })
  const hide = usePrefs((s) => s.hideAmounts)
  const { rates } = useRates()
  const recurring = useRecurring()
  const loans = useLoans()
  const debts = useDebts()
  const sheets = usePaymentSheets()
  const rel = useRelDay()
  const [now] = useState(() => Date.now())
  const [showClosed, setShowClosed] = useState(false)

  const fmt = (v: number, cur = 'UAH') => formatMoney(v, cur, { lang, compactZeroFraction: true })
  const m = (...a: Parameters<typeof fmt>) => <Money>{fmt(...a)}</Money>
  const ms = (...a: Parameters<typeof fmt>) => maskText(hide, fmt(...a))
  const dayFmt = (ms: number) => format(ms, 'd MMM', { locale: dfLocale(lang) })

  const soon = useMemo(
    () => upcoming({ recurring, loans, debts }, now, 7),
    [recurring, loans, debts, now],
  )
  const monthly = monthlyTotals(recurring, rates)
  const loansMonthly = loans.reduce((s, l) => {
    const st = loanState(l, now)
    return st.done ? s : s + (convert(st.monthly, l.currency, 'UAH', rates) ?? 0)
  }, 0)
  const { owe, owed } = liabilities(loans, debts, rates)

  const activeLoans = loans.filter((l) => !loanState(l, now).done)
  const closedLoans = loans.filter((l) => loanState(l, now).done)
  const openDebts = debts.filter((d) => !d.closedAt)
  const closedDebts = debts.filter((d) => d.closedAt)

  return (
    <Page title={t('payments.title')} back="/more">
      <div className="grid gap-5 lg:grid-cols-[1fr_1.2fr] [&>*]:min-w-0">
        <div className="flex flex-col gap-5">
          <GlassCard strong className="grid grid-cols-2 gap-3 text-sm">
            <div>
              <p className="text-muted">{t('payments.regularMonth')}</p>
              <p className="tabular text-lg font-bold">{m(monthly.expense)}</p>
            </div>
            <div>
              <p className="text-muted">{t('payments.loansMonth')}</p>
              <p className="tabular text-lg font-bold">{m(loansMonthly)}</p>
            </div>
            <div>
              <p className="text-muted">{t('payments.iOwe')}</p>
              <p className="tabular text-lg font-bold text-expense">{m(owe)}</p>
            </div>
            <div>
              <p className="text-muted">{t('payments.owedToMe')}</p>
              <p className="tabular text-lg font-bold text-income">{m(owed)}</p>
            </div>
          </GlassCard>

          <section>
            <SectionTitle>{t('upcoming.title')}</SectionTitle>
            <GlassCard padded={false} className="p-2">
              {soon.length ? (
                <UpcomingList items={soon} now={now} />
              ) : (
                <p className="flex items-center justify-center gap-2 px-3 py-6 text-sm text-muted">
                  <CalendarClock size={16} /> {t('upcoming.none')}
                </p>
              )}
            </GlassCard>
          </section>
        </div>

        <section className="flex flex-col gap-3">
          <Segmented<Tab>
            ariaLabel={t('payments.title')}
            value={tab}
            onChange={setTab}
            options={[
              { value: 'regular', label: t('payments.tabs.regular') },
              { value: 'loans', label: t('payments.tabs.loans') },
              { value: 'debts', label: t('payments.tabs.debts') },
            ]}
          />

          {tab === 'regular' && (
            <GlassCard padded={false} className="flex flex-col gap-1 p-2">
              {recurring.length === 0 && (
                <p className="px-3 py-5 text-center text-sm text-muted">{t('recurring.empty')}</p>
              )}
              {[...recurring]
                .sort((a, b) => (nextOccurrence(a) ?? Infinity) - (nextOccurrence(b) ?? Infinity))
                .map((r) => {
                  const next = nextOccurrence(r)
                  return (
                    <button
                      key={r.id}
                      type="button"
                      onClick={() => sheets.editRecurring(r.id)}
                      className={`flex min-h-16 items-center gap-3 rounded-2xl px-2 py-2 text-left hover:bg-surface-2/50 ${r.active && next !== null ? '' : 'opacity-50'}`}
                    >
                      <IconBadge icon={r.icon} color={r.color} size={42} />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-medium">
                          {r.name}
                          {r.auto && (
                            <span className="ml-2 rounded-full bg-accent/15 px-2 py-0.5 text-[11px] font-medium text-lavender">
                              {t('recurring.autoBadge')}
                            </span>
                          )}
                        </span>
                        <span className="block truncate text-sm text-muted">
                          {[
                            everyLabel(t, r.freq, r.every),
                            !r.active
                              ? t('recurring.paused')
                              : next === null
                                ? t('recurring.finished')
                                : `${t('recurring.nextShort')} ${dayFmt(next)} (${rel(next, now)})`,
                          ].join(' · ')}
                        </span>
                      </span>
                      <span
                        className={`tabular shrink-0 font-semibold ${r.type === 'income' ? 'text-income' : ''}`}
                      >
                        {m(r.amount, r.currency)}
                      </span>
                    </button>
                  )
                })}
              <button type="button" className={addBtn} onClick={() => sheets.editRecurring(null)}>
                <Repeat size={18} />
                {t('recurring.new')}
              </button>
            </GlassCard>
          )}

          {tab === 'loans' && (
            <GlassCard padded={false} className="flex flex-col gap-1 p-2">
              {loans.length === 0 && (
                <p className="px-3 py-5 text-center text-sm text-muted">{t('loans.empty')}</p>
              )}
              {[...activeLoans, ...(showClosed ? closedLoans : [])].map((l) => {
                const s = loanState(l, now)
                return (
                  <button
                    key={l.id}
                    type="button"
                    onClick={() => sheets.openLoan(l.id)}
                    className={`flex min-h-16 flex-col gap-1.5 rounded-2xl px-2 py-2 text-left hover:bg-surface-2/50 ${s.done ? 'opacity-60' : ''}`}
                  >
                    <span className="flex w-full items-center gap-3">
                      <IconBadge icon={l.icon} color={l.color} size={42} />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-medium">{l.name}</span>
                        <span
                          className={`block truncate text-sm ${s.overdue ? 'text-expense' : 'text-muted'}`}
                        >
                          {s.done
                            ? t('loans.repaid')
                            : [
                                t(`loans.kind.${l.kind}`),
                                s.next &&
                                  `${ms(s.next.payment, l.currency)} ${rel(s.next.date, now)}`,
                              ]
                                .filter(Boolean)
                                .join(' · ')}
                        </span>
                      </span>
                      <span className="shrink-0 text-right">
                        <span className="tabular block font-semibold">{m(s.left, l.currency)}</span>
                        <span className="block text-xs text-muted">
                          {s.paidCount}/{s.schedule.length}
                        </span>
                      </span>
                    </span>
                    <span className="ml-[54px] h-1.5 overflow-hidden rounded-full bg-surface-2">
                      <span
                        className="block h-full rounded-full bg-accent"
                        style={{
                          width: `${(s.paidCount / Math.max(1, s.schedule.length)) * 100}%`,
                        }}
                      />
                    </span>
                  </button>
                )
              })}
              {closedLoans.length > 0 && (
                <button
                  type="button"
                  onClick={() => setShowClosed((v) => !v)}
                  className="min-h-11 text-sm font-medium text-muted"
                >
                  {showClosed
                    ? t('payments.hideClosed')
                    : t('payments.showClosed', { count: closedLoans.length })}
                </button>
              )}
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  className={addBtn}
                  onClick={() => sheets.editLoan(null, 'credit')}
                >
                  <Landmark size={18} />
                  {t('loans.kind.credit')}
                </button>
                <button
                  type="button"
                  className={addBtn}
                  onClick={() => sheets.editLoan(null, 'installment')}
                >
                  <Plus size={18} />
                  {t('loans.kind.installment')}
                </button>
              </div>
            </GlassCard>
          )}

          {tab === 'debts' && <WhoOwesWhom debts={debts} />}
          {tab === 'debts' && (
            <GlassCard padded={false} className="flex flex-col gap-1 p-2">
              {debts.length === 0 && (
                <p className="px-3 py-5 text-center text-sm text-muted">{t('debts.empty')}</p>
              )}
              {[...openDebts, ...(showClosed ? closedDebts : [])].map((d) => {
                const overdue = !d.closedAt && !!d.dueDate && d.dueDate < now
                return (
                  <button
                    key={d.id}
                    type="button"
                    onClick={() => sheets.openDebt(d.id)}
                    className={`flex min-h-16 items-center gap-3 rounded-2xl px-2 py-2 text-left hover:bg-surface-2/50 ${d.closedAt ? 'opacity-60' : ''}`}
                  >
                    <IconBadge
                      icon={HandCoins}
                      color={d.direction === 'i_owe' ? '#F97316' : '#22C55E'}
                      size={42}
                    />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium">{d.person}</span>
                      <span
                        className={`block truncate text-sm ${overdue ? 'text-expense' : 'text-muted'}`}
                      >
                        {[
                          d.direction === 'i_owe' ? t('debts.iOwe') : t('debts.owedToMe'),
                          d.closedAt
                            ? t('debts.closed')
                            : d.dueDate && `${t('debts.dueShort')} ${dayFmt(d.dueDate)}`,
                          d.note,
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                      </span>
                    </span>
                    <span
                      className={`tabular shrink-0 font-semibold ${d.direction === 'i_owe' ? 'text-expense' : 'text-income'}`}
                    >
                      {m(d.closedAt ? d.amount : debtLeft(d), d.currency)}
                    </span>
                  </button>
                )
              })}
              {closedDebts.length > 0 && (
                <button
                  type="button"
                  onClick={() => setShowClosed((v) => !v)}
                  className="min-h-11 text-sm font-medium text-muted"
                >
                  {showClosed
                    ? t('payments.hideClosed')
                    : t('payments.showClosed', { count: closedDebts.length })}
                </button>
              )}
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  className={addBtn}
                  onClick={() => sheets.editDebt(null, 'i_owe')}
                >
                  <Plus size={18} />
                  {t('debts.iOwe')}
                </button>
                <button
                  type="button"
                  className={addBtn}
                  onClick={() => sheets.editDebt(null, 'owed_to_me')}
                >
                  <Plus size={18} />
                  {t('debts.owedToMe')}
                </button>
              </div>
            </GlassCard>
          )}
        </section>
      </div>
    </Page>
  )
}

/** Home block: what to pay in the next days. Hidden when there is nothing. */
export function UpcomingHomeCard() {
  const { t } = useTranslation()
  const recurring = useRecurring()
  const loans = useLoans()
  const debts = useDebts()
  const [now] = useState(() => Date.now())
  const items = useMemo(
    () => upcoming({ recurring, loans, debts }, now, 7),
    [recurring, loans, debts, now],
  )
  if (!items.length) return null
  return (
    <section className="min-w-0">
      <SectionTitle
        action={
          <a href="#/payments" className="text-sm font-medium text-lavender">
            {t('common.all')}
          </a>
        }
      >
        {t('upcoming.title')}
      </SectionTitle>
      <GlassCard padded={false} className="p-2">
        <UpcomingList items={items.slice(0, 4)} now={now} />
      </GlassCard>
    </section>
  )
}
