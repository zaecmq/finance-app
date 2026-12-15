import { differenceInCalendarDays } from 'date-fns'
import { Check, HandCoins, Landmark, SkipForward } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { db } from '../../shared/db/db'
import { haptic } from '../../shared/lib/haptic'
import { formatMoney } from '../../shared/lib/money'
import { usePrefs } from '../../shared/prefs/store'
import { IconBadge } from '../../shared/ui/Field'
import { toast } from '../../shared/ui/Toast'
import { useRates } from '../rates/useRates'
import { confirmRecurring, payLoan, skipRecurring } from './actions'
import { loanState, type UpcomingItem } from './calc'
import { usePaymentSheets } from './store'

/** "сьогодні", "завтра", "через 3 дні", "2 дні тому" */
export function useRelDay() {
  const { t, i18n } = useTranslation()
  return (ms: number, now: number) => {
    const days = differenceInCalendarDays(ms, now)
    if (days === 0) return t('dates.today').toLowerCase()
    return new Intl.RelativeTimeFormat(i18n.language, { numeric: 'auto' }).format(days, 'day')
  }
}

/** Rows of things to pay soon, each with a one-tap action. */
export function UpcomingList({ items, now }: { items: UpcomingItem[]; now: number }) {
  const { t, i18n } = useTranslation()
  const hide = usePrefs((s) => s.hideAmounts)
  const { rates } = useRates()
  const rel = useRelDay()
  const sheets = usePaymentSheets()
  const today = new Date(now).setHours(0, 0, 0, 0)

  return (
    <div className="flex flex-col gap-1">
      {items.map((u) => {
        const overdue = u.date < today
        const money = hide
          ? '••••'
          : formatMoney(u.amount, u.currency, { lang: i18n.language, compactZeroFraction: true })
        let icon = <IconBadge icon={Landmark} color="#64748B" size={42} />
        let title = ''
        let sub = ''
        let action: (() => Promise<void>) | null = null
        let open = () => {}
        let skip: (() => Promise<void>) | null = null
        if (u.kind === 'recurring') {
          const r = u.item
          icon = <IconBadge icon={r.icon} color={r.color} size={42} />
          title = r.name
          sub = u.auto ? t('upcoming.auto') : r.type === 'income' ? t('upcoming.expected') : ''
          open = () => sheets.editRecurring(r.id)
          if (!u.auto) {
            action = async () => {
              await confirmRecurring(db, r, rates)
              toast(t('upcoming.confirmed'))
            }
            skip = async () => {
              await skipRecurring(db, r)
              toast(t('upcoming.skipped'))
            }
          }
        } else if (u.kind === 'loan') {
          const l = u.item
          icon = <IconBadge icon={l.icon} color={l.color} size={42} />
          title = l.name
          sub = `${u.n}/${loanState(l).schedule.length}`
          open = () => sheets.openLoan(l.id)
          action = async () => {
            await payLoan(
              db,
              l,
              u.n,
              { accountId: l.accountId ?? null, note: `${l.name} · ${sub}` },
              rates,
            )
            toast(t('loans.paidToast'))
          }
        } else {
          const d = u.item
          icon = <IconBadge icon={HandCoins} color="#F59E0B" size={42} />
          title = d.person
          sub = d.direction === 'i_owe' ? t('upcoming.returnDebt') : t('upcoming.waitDebt')
          open = () => sheets.openDebt(d.id)
        }
        const income =
          u.kind === 'recurring'
            ? u.item.type === 'income'
            : u.kind === 'debt' && u.item.direction === 'owed_to_me'
        return (
          <div
            key={`${u.kind}-${u.id}`}
            className="flex min-h-16 items-center gap-2 rounded-2xl px-2 py-1.5"
          >
            <button
              type="button"
              onClick={open}
              className="flex min-w-0 flex-1 items-center gap-3 text-left"
            >
              {icon}
              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium">{title}</span>
                <span
                  className={`block truncate text-sm ${overdue ? 'text-expense' : 'text-muted'}`}
                >
                  {[rel(u.date, now), sub].filter(Boolean).join(' · ')}
                </span>
              </span>
              <span className={`tabular shrink-0 font-semibold ${income ? 'text-income' : ''}`}>
                {money}
              </span>
            </button>
            {skip && (
              <button
                type="button"
                aria-label={t('upcoming.skip')}
                title={t('upcoming.skip')}
                onClick={() => {
                  haptic(5)
                  void skip!()
                }}
                className="grid size-10 shrink-0 place-items-center rounded-full text-muted hover:bg-surface-2"
              >
                <SkipForward size={18} />
              </button>
            )}
            {action && (
              <button
                type="button"
                aria-label={t('upcoming.pay')}
                title={t('upcoming.pay')}
                onClick={() => {
                  haptic()
                  void action!()
                }}
                className="grid size-10 shrink-0 place-items-center rounded-full bg-accent/20 text-lavender ring-1 ring-accent/40 hover:bg-accent/30"
              >
                <Check size={18} />
              </button>
            )}
          </div>
        )
      })}
    </div>
  )
}
