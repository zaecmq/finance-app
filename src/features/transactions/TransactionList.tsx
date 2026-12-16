import { countsInStats } from '../../shared/lib/tx'
import { ArrowLeftRight, HandCoins, Receipt } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useTxSheet } from '../../app/nav'
import { useCategoryName } from '../../shared/data/hooks'
import type { Account, Category, Tag, Transaction } from '../../shared/db/types'
import { dayHeader, dayKey } from '../../shared/lib/dates'
import { formatMoney } from '../../shared/lib/money'
import { IconBadge } from '../../shared/ui/Field'
import { toUAH } from '../insights/insights'
import { useRates } from '../rates/useRates'
import { usePrefs } from '../../shared/prefs/store'
import { Money } from '../../shared/ui/Money'

export interface ListContext {
  accounts: Map<string, Account>
  categories: Map<string, Category>
  tags: Map<string, Tag>
}

export function TransactionRow({ tx, ctx }: { tx: Transaction; ctx: ListContext }) {
  const { i18n, t } = useTranslation()
  const hide = usePrefs((s) => s.hideAmounts)
  const edit = useTxSheet((s) => s.edit)
  const catName = useCategoryName()
  const cat = tx.categoryId ? ctx.categories.get(tx.categoryId) : undefined
  const from = ctx.accounts.get(tx.accountId)
  const to = tx.toAccountId ? ctx.accounts.get(tx.toAccountId) : undefined

  const isTransfer = tx.type === 'transfer'
  const isDebt = !!tx.debtId
  const title = isTransfer
    ? t('actions.transfer')
    : isDebt
      ? t(tx.type === 'expense' ? 'debts.txOut' : 'debts.txIn')
      : catName(cat)
  const tagNames = tx.tagIds
    .map((id) => ctx.tags.get(id)?.name)
    .filter(Boolean)
    .map((n) => `#${n}`)
  const subtitle = [
    tx.note,
    isTransfer ? `${from?.name ?? '?'} → ${to?.name ?? '?'}` : from?.name,
    ...tagNames,
  ]
    .filter(Boolean)
    .join(' · ')

  const amountText = formatMoney(tx.type === 'expense' ? -tx.amount : tx.amount, tx.currency, {
    lang: i18n.language,
    signed: tx.type === 'income',
  })

  return (
    <button
      type="button"
      onClick={() => edit(tx.id)}
      className="flex min-h-16 w-full items-center gap-3 rounded-2xl px-2 py-2 text-left transition-colors hover:bg-surface-2/50"
    >
      {isTransfer ? (
        <IconBadge icon={ArrowLeftRight} color="#A78BFA" size={42} />
      ) : isDebt ? (
        <IconBadge icon={HandCoins} color="#F59E0B" size={42} />
      ) : (
        <IconBadge
          icon={cat?.icon ?? 'circle-ellipsis'}
          color={cat?.color ?? '#94A3B8'}
          size={42}
        />
      )}
      <span className="min-w-0 flex-1">
        <span className="flex min-w-0 items-center gap-1.5">
          <span className="truncate font-medium">{title}</span>
          {tx.receiptImage && (
            <Receipt size={14} className="shrink-0 text-muted" aria-label={t('receipt.photo')} />
          )}
        </span>
        {subtitle && <span className="block truncate text-sm text-muted">{subtitle}</span>}
      </span>
      <span className="shrink-0 text-right">
        <span
          className={`tabular block font-semibold ${
            tx.type === 'income' && !isDebt
              ? 'text-income'
              : isTransfer
                ? 'text-muted'
                : 'text-text'
          }`}
        >
          <Money>{amountText}</Money>
        </span>
        {!hide && tx.splitShare ? (
          <span className="tabular block text-xs text-muted">
            {t('split.mine', {
              amount: formatMoney(tx.amount - tx.splitShare, tx.currency, { lang: i18n.language }),
            })}
          </span>
        ) : null}
        {!hide && tx.cashback ? (
          <span className="tabular block text-xs text-income">
            {t('tx.cashbackShort', {
              amount: formatMoney(tx.cashback, tx.currency, { lang: i18n.language }),
            })}
          </span>
        ) : null}
        {isTransfer && tx.toAmount !== undefined && to && !hide && (
          <span className="tabular block text-xs text-muted">
            → {formatMoney(tx.toAmount, to.currency, { lang: i18n.language })}
          </span>
        )}
      </span>
    </button>
  )
}

const PAGE = 150

/** Transactions grouped by day, with a running "show more". */
export function TransactionList({
  txs,
  ctx,
  dayTotals = true,
}: {
  txs: Transaction[]
  ctx: ListContext
  dayTotals?: boolean
}) {
  const { t, i18n } = useTranslation()
  const hide = usePrefs((s) => s.hideAmounts)
  const { rates } = useRates()
  const [limit, setLimit] = useState(PAGE)

  const groups = useMemo(() => {
    const out: { key: number; items: Transaction[]; spent: number }[] = []
    for (const tx of txs.slice(0, limit)) {
      const key = dayKey(tx.date)
      let g = out[out.length - 1]
      if (!g || g.key !== key) {
        g = { key, items: [], spent: 0 }
        out.push(g)
      }
      g.items.push(tx)
      if (tx.type === 'expense' && countsInStats(tx)) g.spent += toUAH(tx, rates) ?? 0
    }
    return out
  }, [txs, limit, rates])

  const words = { today: t('dates.today'), yesterday: t('dates.yesterday') }

  return (
    <div className="flex flex-col gap-4">
      {groups.map((g) => (
        <section key={g.key}>
          <div className="mb-1 flex items-baseline justify-between px-2">
            <h3 className="text-[13px] font-semibold text-muted first-letter:uppercase">
              {dayHeader(g.key, i18n.language, words)}
            </h3>
            {dayTotals && g.spent > 0 && !hide && (
              <span className="tabular text-[13px] text-muted">
                −{formatMoney(g.spent, 'UAH', { lang: i18n.language, compactZeroFraction: true })}
              </span>
            )}
          </div>
          <div className="flex flex-col">
            {g.items.map((tx) => (
              <TransactionRow key={tx.id} tx={tx} ctx={ctx} />
            ))}
          </div>
        </section>
      ))}
      {txs.length > limit && (
        <button
          type="button"
          onClick={() => setLimit((l) => l + PAGE)}
          className="min-h-12 rounded-2xl text-sm font-medium text-lavender hover:bg-surface-2/50"
        >
          {t('tx.showMore', { count: txs.length - limit })}
        </button>
      )}
    </div>
  )
}
