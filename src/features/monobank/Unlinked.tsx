import { Archive, Check, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useAccounts, useTransactions } from '../../shared/data/hooks'
import { db } from '../../shared/db/db'
import { useSetting } from '../../shared/db/settings'
import { ConfirmSheet } from '../../shared/ui/Confirm'
import { IconBadge, PrimaryButton } from '../../shared/ui/Field'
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
  const [confirm, setConfirm] = useState(false)
  const [picked, setPicked] = useState<Set<string>>(new Set())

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
    // an empty jar has no operations at all — still one that came from the bank
    return !c || (c.bank > 0 && c.other === 0)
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
  const ids = list.map((a) => a.id).filter((id) => picked.has(id))
  const allPicked = ids.length === list.length
  const toggle = (id: string) =>
    setPicked((p) => {
      const n = new Set(p)
      if (n.has(id)) n.delete(id)
      else n.add(id)
      return n
    })

  const archive = async () => {
    await db.accounts.where('id').anyOf(ids).modify({ archived: true })
    setPicked(new Set())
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
    setPicked(new Set())
    toast(t('mono.unlinkedDeleted', { count: ids.length }))
  }

  return (
    <section>
      <SectionTitle>{t('mono.unlinkedTitle')}</SectionTitle>
      <GlassCard className="flex flex-col gap-3">
        <p className="text-sm text-muted">{t('mono.unlinkedHint')}</p>
        <button
          type="button"
          onClick={() => setPicked(allPicked ? new Set() : new Set(list.map((a) => a.id)))}
          className="min-h-10 self-start text-sm font-medium text-lavender"
        >
          {allPicked ? t('mono.unpickAll') : t('mono.pickAll')}
        </button>
        <div className="-mx-2 flex flex-col">
          {list.map((a) => {
            const on = picked.has(a.id)
            return (
              <button
                key={a.id}
                type="button"
                role="checkbox"
                aria-checked={on}
                onClick={() => toggle(a.id)}
                className={`flex min-h-14 w-full items-center gap-3 rounded-2xl px-2 py-2 text-left transition-colors ${
                  on ? 'bg-accent/12' : 'hover:bg-surface-2/50'
                }`}
              >
                <span
                  className={`grid size-6 shrink-0 place-items-center rounded-lg ring-2 transition-colors ${
                    on ? 'bg-accent text-white ring-accent' : 'ring-line'
                  }`}
                  aria-hidden
                >
                  {on && <Check size={16} strokeWidth={3} />}
                </span>
                <IconBadge icon={a.icon} color={a.color} size={36} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">{a.name}</span>
                  <span className="block text-sm text-muted">{a.currency}</span>
                </span>
              </button>
            )
          })}
        </div>
        <div className="grid grid-cols-2 gap-2">
          <PrimaryButton tone="ghost" disabled={ids.length === 0} onClick={() => void archive()}>
            <Archive size={18} />
            {t('mono.unlinkedArchive')}
            {ids.length > 0 && ` (${ids.length})`}
          </PrimaryButton>
          <PrimaryButton tone="danger" disabled={ids.length === 0} onClick={() => setConfirm(true)}>
            <Trash2 size={18} />
            {t('common.delete')}
            {ids.length > 0 && ` (${ids.length})`}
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
        {t('mono.unlinkedDeleteText', {
          names: list
            .filter((a) => picked.has(a.id))
            .map((a) => a.name)
            .join(', '),
        })}
      </ConfirmSheet>
    </section>
  )
}
