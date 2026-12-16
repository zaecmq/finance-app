import { Check, HandCoins } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { db } from '../../shared/db/db'
import { formatMoney } from '../../shared/lib/money'
import { usePrefs } from '../../shared/prefs/store'
import { IconBadge, PrimaryButton } from '../../shared/ui/Field'
import { GlassCard, SectionTitle } from '../../shared/ui/GlassCard'
import { Sheet } from '../../shared/ui/Sheet'
import { toast } from '../../shared/ui/Toast'
import { useRates } from '../rates/useRates'
import { settleUp, whoOwesWhom, type PersonBalance } from './actions'
import { AccountChips } from './Pickers'
import type { Debt } from './types'
import { maskText, Money } from '../../shared/ui/Money'

/** "Хто кому винен": net balance with each person + "Розрахувались". */
export function WhoOwesWhom({ debts }: { debts: Debt[] }) {
  const { t, i18n } = useTranslation()
  const hide = usePrefs((s) => s.hideAmounts)
  const rows = whoOwesWhom(debts)
  const [row, setRow] = useState<PersonBalance | null>(null)
  if (!rows.length) return null
  const fmt = (v: number, cur: string) =>
    formatMoney(v, cur, { lang: i18n.language, compactZeroFraction: true })
  const ms = (...a: Parameters<typeof fmt>) => maskText(hide, fmt(...a))
  return (
    <section>
      <SectionTitle>{t('split.whoOwes')}</SectionTitle>
      <GlassCard padded={false} className="flex flex-col gap-1 p-2">
        {rows.map((r) => (
          <div
            key={`${r.person}-${r.currency}`}
            className="flex min-h-16 items-center gap-3 px-2 py-1.5"
          >
            <IconBadge icon={HandCoins} color={r.net >= 0 ? '#22C55E' : '#F97316'} size={42} />
            <span className="min-w-0 flex-1">
              <span className="block truncate font-medium">{r.person}</span>
              <span
                className={`tabular block text-sm ${r.net >= 0 ? 'text-income' : 'text-expense'}`}
              >
                {r.net === 0
                  ? t('split.even')
                  : r.net > 0
                    ? t('split.owesYou', { amount: ms(r.net, r.currency) })
                    : t('split.youOwe', { amount: ms(-r.net, r.currency) })}
              </span>
            </span>
            <button
              type="button"
              onClick={() => setRow(r)}
              className="min-h-10 shrink-0 rounded-full bg-accent/20 px-3.5 text-sm font-semibold text-lavender ring-1 ring-accent/40 hover:bg-accent/30"
            >
              {t('split.settle')}
            </button>
          </div>
        ))}
      </GlassCard>
      <SettleSheet row={row} onClose={() => setRow(null)} />
    </section>
  )
}

function SettleSheet({ row, onClose }: { row: PersonBalance | null; onClose: () => void }) {
  const { t, i18n } = useTranslation()
  const { rates } = useRates()
  const [accountId, setAccountId] = useState<string | null>(null)
  useEffect(() => setAccountId(null), [row])
  if (!row) return null
  const money = (v: number) => formatMoney(Math.abs(v), row.currency, { lang: i18n.language })
  const ins = row.debts.filter((d) => d.direction === 'owed_to_me').length
  const outs = row.debts.length - ins
  return (
    <Sheet open={!!row} onClose={onClose} title={t('split.settleTitle', { person: row.person })}>
      <div className="flex flex-col gap-4">
        <p
          className={`tabular text-center text-3xl font-bold ${row.net >= 0 ? 'text-income' : 'text-expense'}`}
        >
          {row.net >= 0 ? '+' : '−'}
          <Money>{money(row.net)}</Money>
        </p>
        <p className="text-center text-sm text-muted">
          {row.net >= 0
            ? t('split.settleIn', { person: row.person })
            : t('split.settleOut', { person: row.person })}
          {ins && outs ? ` ${t('split.settleMixed')}` : ''}
        </p>
        <AccountChips
          value={accountId}
          onChange={setAccountId}
          currency={row.currency}
          label={row.net >= 0 ? t('debts.payTo') : t('debts.payFrom')}
          noneLabel={t('debts.noAccount')}
        />
        <PrimaryButton
          onClick={async () => {
            await settleUp(db, row, accountId, rates)
            toast(t('split.settled'))
            onClose()
          }}
        >
          <Check size={18} />
          {t('split.settle')}
        </PrimaryButton>
      </div>
    </Sheet>
  )
}
