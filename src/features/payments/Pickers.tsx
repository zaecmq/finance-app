import { useTranslation } from 'react-i18next'
import { useAccounts, useCategories, useCategoryName } from '../../shared/data/hooks'
import type { CategoryKind } from '../../shared/db/types'
import { haptic } from '../../shared/lib/haptic'
import { IconBadge, Label } from '../../shared/ui/Field'

const chip = (active: boolean) =>
  `flex min-h-11 shrink-0 items-center gap-2 rounded-2xl px-2.5 py-1.5 text-sm font-medium ring-1 transition-colors ${
    active ? 'bg-accent/20 ring-accent/60' : 'bg-surface-2/70 ring-line hover:bg-surface-2'
  }`

/** Horizontal list of accounts to pick one (optionally "none"). */
export function AccountChips({
  value,
  onChange,
  label,
  noneLabel,
  currency,
}: {
  value: string | null
  onChange: (id: string | null) => void
  label?: string
  /** show a "none" chip with this text */
  noneLabel?: string
  /** only accounts in this currency */
  currency?: string
}) {
  const accounts = useAccounts().filter(
    (a) => !a.archived && (!currency || a.currency === currency),
  )
  return (
    <div>
      {label && <Label>{label}</Label>}
      <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
        {noneLabel && (
          <button type="button" className={chip(value === null)} onClick={() => onChange(null)}>
            {noneLabel}
          </button>
        )}
        {accounts.map((a) => (
          <button
            key={a.id}
            type="button"
            className={chip(value === a.id)}
            onClick={() => {
              haptic(5)
              onChange(a.id)
            }}
          >
            <IconBadge icon={a.icon} color={a.color} size={28} />
            <span className="max-w-32 truncate">{a.name}</span>
            <span className="text-xs text-muted">{a.currency}</span>
          </button>
        ))}
      </div>
    </div>
  )
}

/** Horizontal list of categories of one kind (top level + subs). */
export function CategoryChips({
  kind,
  value,
  onChange,
  label,
}: {
  kind: CategoryKind
  value: string | null
  onChange: (id: string | null) => void
  label?: string
}) {
  const { t } = useTranslation()
  const name = useCategoryName()
  const cats = useCategories().filter((c) => c.kind === kind)
  const ordered = cats
    .filter((c) => !c.parentId)
    .flatMap((p) => [p, ...cats.filter((c) => c.parentId === p.id)])
  return (
    <div>
      {label && <Label>{label}</Label>}
      <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
        {ordered.map((c) => (
          <button
            key={c.id}
            type="button"
            className={chip(value === c.id)}
            onClick={() => {
              haptic(5)
              onChange(c.id)
            }}
          >
            <IconBadge icon={c.icon} color={c.color} size={28} />
            <span className="max-w-32 truncate">{name(c)}</span>
          </button>
        ))}
        <button type="button" className={chip(value === null)} onClick={() => onChange(null)}>
          {t('tx.noCategory')}
        </button>
      </div>
    </div>
  )
}
