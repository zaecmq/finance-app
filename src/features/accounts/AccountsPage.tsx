import { ChevronDown, ChevronUp, Plus } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useAccountSheet } from '../../app/nav'
import { useAccounts, useBalances, useTransactions } from '../../shared/data/hooks'
import type { Account } from '../../shared/db/types'
import { formatMoney } from '../../shared/lib/money'
import { usePrefs } from '../../shared/prefs/store'
import { GlassCard, SectionTitle } from '../../shared/ui/GlassCard'
import { IconBadge, ListRow, PrimaryButton } from '../../shared/ui/Field'
import { EmptyState, Page } from '../../shared/ui/Page'
import { ArchiveRestore, WalletCards } from 'lucide-react'
import { db } from '../../shared/db/db'
import { toast } from '../../shared/ui/Toast'
import { SortableAccounts } from './SortableAccounts'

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

  const row = (a: Account) => (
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
          <>
            <GlassCard padded={false} className="p-2">
              <SortableAccounts
                accounts={active}
                renderRow={row}
                onArchive={(a) => {
                  void db.accounts.update(a.id, { archived: true })
                  toast(t('accounts.archivedNamed', { name: a.name }))
                }}
              />
            </GlassCard>
            {active.length > 1 && (
              <p className="-mt-3 px-2 text-xs text-muted">{t('accounts.reorderHint')}</p>
            )}
          </>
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
                {archived.map((a) => (
                  <div key={a.id} className="flex items-center">
                    <div className="min-w-0 flex-1">{row(a)}</div>
                    <button
                      type="button"
                      onClick={() => {
                        void db.accounts.update(a.id, { archived: false })
                        toast(t('accounts.restored'))
                      }}
                      aria-label={t('accounts.unarchive')}
                      title={t('accounts.unarchive')}
                      className="grid size-11 shrink-0 place-items-center rounded-full text-lavender hover:bg-surface-2"
                    >
                      <ArchiveRestore size={20} />
                    </button>
                  </div>
                ))}
              </GlassCard>
            )}
          </section>
        )}
      </div>
    </Page>
  )
}
