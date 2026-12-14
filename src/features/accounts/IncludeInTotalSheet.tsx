import { useTranslation } from 'react-i18next'
import { useAccounts, useBalances, useTransactions } from '../../shared/data/hooks'
import { db } from '../../shared/db/db'
import { formatMoney } from '../../shared/lib/money'
import { IconBadge } from '../../shared/ui/Field'
import { Sheet } from '../../shared/ui/Sheet'
import { Switch } from '../../shared/ui/Switch'

/** "Choose balance": which accounts are counted in the big total on the home screen. */
export function IncludeInTotalSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t, i18n } = useTranslation()
  const accounts = useAccounts().filter((a) => !a.archived)
  const balances = useBalances(accounts, useTransactions())

  return (
    <Sheet open={open} onClose={onClose} title={t('home.chooseBalance')}>
      <p className="mb-3 text-sm text-muted">{t('home.chooseBalanceHint')}</p>
      <div className="flex flex-col">
        {accounts.map((a) => (
          <div key={a.id} className="flex min-h-14 items-center gap-3 py-1.5">
            <IconBadge icon={a.icon} color={a.color} size={40} />
            <div className="min-w-0 flex-1">
              <p className="truncate font-medium">{a.name}</p>
              <p className="tabular text-sm text-muted">
                {formatMoney(balances.get(a.id) ?? 0, a.currency, { lang: i18n.language })}
              </p>
            </div>
            <Switch
              checked={a.includeInTotal}
              label={a.name}
              onChange={(v) => void db.accounts.update(a.id, { includeInTotal: v })}
            />
          </div>
        ))}
      </div>
    </Sheet>
  )
}
