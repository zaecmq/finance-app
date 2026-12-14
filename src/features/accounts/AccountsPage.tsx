import { ChevronDown, ChevronUp, Plus } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useAccountSheet } from '../../app/nav'
import { useAccounts, useBalances, useTransactions } from '../../shared/data/hooks'
import { db } from '../../shared/db/db'
import type { Account } from '../../shared/db/types'
import { formatMoney } from '../../shared/lib/money'
import { usePrefs } from '../../shared/prefs/store'
import { GlassCard, SectionTitle } from '../../shared/ui/GlassCard'
import { IconBadge, ListRow, PrimaryButton } from '../../shared/ui/Field'
import { EmptyState, Page } from '../../shared/ui/Page'
import { WalletCards } from 'lucide-react'

export function AccountsPage() {
  const { t, i18n } = useTranslation()
  const accounts = useAccounts()
  const transactions = useTransactions()
  const balances = useBalances(accounts, transactions)
  const hide = usePrefs((s) => s.hideAmounts)
  const showSheet = useAccountSheet((s) => s.show)
  const [showArchived, setShowArchived] = useState(false)

  const active = accounts.filter((a) => !a.archived)
  const archived = accounts.filter((a) => a.archived)

  const move = async (a: Account, dir: -1 | 1) => {
    const i = active.findIndex((x) => x.id === a.id)
    const other = active[i + dir]
    if (!other) return
    await db.transaction('rw', db.accounts, async () => {
      // normalise order values, then swap
      await Promise.all(active.map((x, idx) => db.accounts.update(x.id, { order: idx })))
      await db.accounts.update(a.id, { order: i + dir })
      await db.accounts.update(other.id, { order: i })
    })
  }

  const row = (a: Account, idx?: number) => (
    <div key={a.id} className="flex items-center">
      <div className="min-w-0 flex-1">
        <ListRow
          icon={<IconBadge icon={a.icon} color={a.color} />}
          title={a.name}
          subtitle={`${t(`accountTypes.${a.type}`)} · ${a.currency}${a.includeInTotal ? '' : ` · ${t('accounts.notInTotal')}`}`}
          right={
            <span className="tabular shrink-0 font-semibold">
              {hide
                ? '••••'
                : formatMoney(balances.get(a.id) ?? 0, a.currency, { lang: i18n.language })}
            </span>
          }
          onClick={() => showSheet(a.id)}
          chevron={false}
        />
      </div>
      {idx !== undefined && active.length > 1 && (
        <div className="flex flex-col">
          <button
            type="button"
            aria-label={t('common.moveUp')}
            disabled={idx === 0}
            onClick={() => void move(a, -1)}
            className="grid h-7 w-9 place-items-center text-muted hover:text-text disabled:opacity-20"
          >
            <ChevronUp size={18} />
          </button>
          <button
            type="button"
            aria-label={t('common.moveDown')}
            disabled={idx === active.length - 1}
            onClick={() => void move(a, 1)}
            className="grid h-7 w-9 place-items-center text-muted hover:text-text disabled:opacity-20"
          >
            <ChevronDown size={18} />
          </button>
        </div>
      )}
    </div>
  )

  return (
    <Page title={t('accounts.title')} back="/more">
      <div className="mx-auto flex max-w-2xl flex-col gap-5">
        {active.length === 0 ? (
          <EmptyState
            icon={WalletCards}
            title={t('home.noAccounts')}
            text={t('accounts.emptyText')}
          />
        ) : (
          <GlassCard padded={false} className="p-2">
            {active.map((a, i) => row(a, i))}
          </GlassCard>
        )}
        <PrimaryButton onClick={() => showSheet()}>
          <Plus size={20} />
          {t('accounts.new')}
        </PrimaryButton>

        {archived.length > 0 && (
          <section>
            <button type="button" onClick={() => setShowArchived((v) => !v)} className="w-full">
              <SectionTitle
                action={showArchived ? <ChevronUp size={18} /> : <ChevronDown size={18} />}
              >
                {t('accounts.archived')} ({archived.length})
              </SectionTitle>
            </button>
            {showArchived && (
              <GlassCard padded={false} className="p-2 opacity-80">
                {archived.map((a) => row(a))}
              </GlassCard>
            )}
          </section>
        )}
      </div>
    </Page>
  )
}
