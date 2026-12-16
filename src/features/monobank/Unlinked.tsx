import { Archive, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useAccountSheet } from '../../app/nav'
import { useAccounts, useTransactions } from '../../shared/data/hooks'
import { db } from '../../shared/db/db'
import { useSetting } from '../../shared/db/settings'
import { ConfirmSheet } from '../../shared/ui/Confirm'
import { IconBadge, ListRow, PrimaryButton } from '../../shared/ui/Field'
import { GlassCard, SectionTitle } from '../../shared/ui/GlassCard'
import { toast } from '../../shared/ui/Toast'

/**
 * Monobank accounts in the app that are no longer imported (removed in "What to import").
 * They are kept by default (they may hold history) — here they can be hidden or deleted at once.
 */
export function Unlinked() {
  const { t } = useTranslation()
  const accounts = useAccounts()
  const links = useSetting('mono.links')
  const ever = useSetting('mono.everLinked')
  const txs = useTransactions()
  const showSheet = useAccountSheet((s) => s.show)
  const [confirm, setConfirm] = useState(false)

  const linked = new Set(Object.values(links).map((l) => l.accountId))
  // "was imported": linked before, or (older versions) has only operations that came from the bank
  const sources = new Map<string, { bank: number; other: number }>()
  for (const tx of txs) {
    for (const id of [tx.accountId, tx.toAccountId]) {
      if (!id) continue
      const c = sources.get(id) ?? { bank: 0, other: 0 }
      if (tx.source === 'monobank') c.bank++
      else c.other++
      sources.set(id, c)
    }
  }
  const wasImported = (id: string) => {
    if (ever.includes(id)) return true
    const c = sources.get(id)
    return !!c && c.bank > 0 && c.other === 0
  }
  const list = accounts.filter(
    (a) =>
      a.bank === 'monobank' &&
      !a.archived &&
      !a.deletedAt &&
      !linked.has(a.id) &&
      wasImported(a.id),
  )
  if (list.length === 0) return null
  const ids = list.map((a) => a.id)

  const archive = async () => {
    await db.accounts.where('id').anyOf(ids).modify({ archived: true })
    toast(t('mono.unlinkedArchived', { count: ids.length }))
  }

  const remove = async () => {
    const now = Date.now()
    const set = new Set(ids)
    await db.transaction('rw', db.accounts, db.transactions, async () => {
      await db.accounts.where('id').anyOf(ids).modify({ deletedAt: now })
      await db.transactions
        .filter((tx) => set.has(tx.accountId) || (!!tx.toAccountId && set.has(tx.toAccountId)))
        .modify({ deletedAt: now })
    })
    setConfirm(false)
    toast(t('mono.unlinkedDeleted', { count: ids.length }))
  }

  return (
    <section>
      <SectionTitle>{t('mono.unlinkedTitle')}</SectionTitle>
      <GlassCard className="flex flex-col gap-3">
        <p className="text-sm text-muted">{t('mono.unlinkedHint')}</p>
        <div className="-mx-2 flex flex-col">
          {list.map((a) => (
            <ListRow
              key={a.id}
              icon={<IconBadge icon={a.icon} color={a.color} size={36} />}
              title={a.name}
              subtitle={a.currency}
              onClick={() => showSheet(a.id)}
            />
          ))}
        </div>
        <div className="grid grid-cols-2 gap-2">
          <PrimaryButton tone="ghost" onClick={() => void archive()}>
            <Archive size={18} />
            {t('mono.unlinkedArchive')}
          </PrimaryButton>
          <PrimaryButton tone="danger" onClick={() => setConfirm(true)}>
            <Trash2 size={18} />
            {t('common.delete')}
          </PrimaryButton>
        </div>
      </GlassCard>
      <ConfirmSheet
        open={confirm}
        onClose={() => setConfirm(false)}
        title={t('mono.unlinkedDeleteTitle', { count: ids.length })}
        confirmLabel={t('common.delete')}
        danger
        onConfirm={() => void remove()}
      >
        {t('mono.unlinkedDeleteText', { names: list.map((a) => a.name).join(', ') })}
      </ConfirmSheet>
    </section>
  )
}
