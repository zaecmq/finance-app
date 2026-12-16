import { Check, ChevronDown, Layers } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { useAccounts, useBalances, useTransactions } from '../../shared/data/hooks'
import { haptic } from '../../shared/lib/haptic'
import { formatMoney } from '../../shared/lib/money'
import { usePrefs } from '../../shared/prefs/store'
import { IconBadge } from '../../shared/ui/Field'
import { Sheet } from '../../shared/ui/Sheet'
import { totalIn } from '../accounts/balances'
import { useRates } from '../rates/useRates'
import { Money } from '../../shared/ui/Money'

/** Sheet: "all accounts" or one account, each with its balance. Shared by Operations, Home and Analytics. */
export function AccountPickerSheet({
  open,
  onClose,
  value,
  onChange,
  title,
  allLabel,
  footer,
}: {
  open: boolean
  onClose: () => void
  value: string | undefined
  onChange: (id: string | undefined) => void
  title?: string
  allLabel?: string
  footer?: ReactNode
}) {
  const { t, i18n } = useTranslation()
  const lang = i18n.language
  const { displayCurrency } = usePrefs()
  const all = useAccounts()
  const balances = useBalances(all, useTransactions())
  const { rates } = useRates()
  const accounts = all.filter((a) => !a.archived || a.id === value)
  const total = totalIn(
    displayCurrency,
    accounts.filter((a) => !a.archived),
    balances,
    rates,
  ).total
  const m = (v: number, cur: string) => (
    <Money>{formatMoney(v, cur, { lang, compactZeroFraction: true })}</Money>
  )

  const pick = (id: string | undefined) => {
    haptic(5)
    onChange(id)
    onClose()
  }

  const row = (id: string | undefined, icon: ReactNode, name: string, amount: ReactNode) => {
    const active = value === id
    return (
      <button
        key={id ?? 'all'}
        type="button"
        onClick={() => pick(id)}
        className={`flex min-h-14 w-full items-center gap-3 rounded-2xl px-2 py-2 text-left transition-colors ${
          active ? 'bg-accent/15 ring-1 ring-accent/40' : 'hover:bg-surface-2/60'
        }`}
      >
        {icon}
        <span className="min-w-0 flex-1 truncate font-medium">{name}</span>
        <span className="tabular text-sm font-semibold">{amount}</span>
        <span className="grid w-5 place-items-center text-lavender">
          {active && <Check size={18} />}
        </span>
      </button>
    )
  }

  return (
    <Sheet open={open} onClose={onClose} title={title ?? t('transactions.whichBalance')}>
      <div className="flex flex-col gap-1">
        {row(
          undefined,
          <IconBadge icon={Layers} color="#A78BFA" size={40} />,
          allLabel ?? t('transactions.allAccounts'),
          m(total, displayCurrency),
        )}
        {accounts.map((a) =>
          row(
            a.id,
            <IconBadge icon={a.icon} color={a.color} size={40} />,
            a.name,
            m(balances.get(a.id) ?? 0, a.currency),
          ),
        )}
      </div>
      {footer}
    </Sheet>
  )
}

/**
 * Top-right of the operations list: which balance you are looking at (all accounts or one),
 * with its current amount. Tap → pick another account in one step.
 */
export function AccountSwitch({
  value,
  onChange,
}: {
  value: string | undefined
  onChange: (id: string | undefined) => void
}) {
  const { t, i18n } = useTranslation()
  const lang = i18n.language
  const { displayCurrency } = usePrefs()
  const all = useAccounts()
  const balances = useBalances(all, useTransactions())
  const { rates } = useRates()
  const [open, setOpen] = useState(false)
  const selected = value ? all.find((a) => a.id === value) : undefined
  const total = totalIn(
    displayCurrency,
    all.filter((a) => !a.archived),
    balances,
    rates,
  ).total
  const m = (v: number, cur: string) => (
    <Money>{formatMoney(v, cur, { lang, compactZeroFraction: true })}</Money>
  )

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label={t('transactions.whichBalance')}
        className="glass flex max-w-[58%] min-h-12 shrink-0 items-center gap-2 rounded-2xl py-1.5 pr-2 pl-1.5 text-left"
      >
        {selected ? (
          <IconBadge icon={selected.icon} color={selected.color} size={34} />
        ) : (
          <IconBadge icon={Layers} color="#A78BFA" size={34} />
        )}
        <span className="min-w-0">
          <span className="block truncate text-[12px] leading-tight text-muted">
            {selected?.name ?? t('transactions.allAccounts')}
          </span>
          <span className="tabular block truncate text-[15px] leading-tight font-bold">
            {selected
              ? m(balances.get(selected.id) ?? 0, selected.currency)
              : m(total, displayCurrency)}
          </span>
        </span>
        <ChevronDown size={16} className="shrink-0 text-muted" aria-hidden />
      </button>
      <AccountPickerSheet
        open={open}
        onClose={() => setOpen(false)}
        value={value}
        onChange={onChange}
      />
    </>
  )
}
