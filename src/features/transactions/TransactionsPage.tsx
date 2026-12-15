import { countsInStats } from '../../shared/lib/tx'
import { ReceiptText, Search, SlidersHorizontal, X } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useSearchParams } from 'react-router-dom'
import {
  useAccounts,
  useCategories,
  useCategoryName,
  useTags,
  useTransactions,
} from '../../shared/data/hooks'
import { formatMoney } from '../../shared/lib/money'
import { usePrefs } from '../../shared/prefs/store'
import { GlassCard } from '../../shared/ui/GlassCard'
import { EmptyState, Page } from '../../shared/ui/Page'
import { toUAH } from '../insights/insights'
import { useRates } from '../rates/useRates'
import { AccountSwitch } from './AccountSwitch'
import { FilterSheet } from './FilterSheet'
import { activeFilterCount, filterTransactions, type TxFilter } from './filters'
import { TransactionList } from './TransactionList'

export function TransactionsPage() {
  const { t, i18n } = useTranslation()
  const [params, setParams] = useSearchParams()
  const accounts = useAccounts()
  const categories = useCategories()
  const tags = useTags()
  const txs = useTransactions()
  const catName = useCategoryName()
  const { rates } = useRates()
  const hide = usePrefs((s) => s.hideAmounts)
  const [filterOpen, setFilterOpen] = useState(false)

  // filters live in the URL (?account=…) so "back" and links from the home screen work
  const filter: TxFilter = useMemo(() => {
    const num = (k: string) => (params.get(k) ? Number(params.get(k)) : undefined)
    return {
      text: params.get('q') ?? undefined,
      type: (params.get('type') as TxFilter['type']) ?? undefined,
      accountId: params.get('account') ?? undefined,
      categoryId: params.get('category') ?? undefined,
      tagId: params.get('tag') ?? undefined,
      from: num('from'),
      to: num('to'),
      minAmount: num('min'),
      maxAmount: num('max'),
    }
  }, [params])

  const setFilter = (f: TxFilter) => {
    const p = new URLSearchParams()
    const put = (k: string, v: string | number | undefined) =>
      v !== undefined && v !== '' && p.set(k, String(v))
    put('q', f.text)
    put('type', f.type)
    put('account', f.accountId)
    put('category', f.categoryId)
    put('tag', f.tagId)
    put('from', f.from)
    put('to', f.to)
    put('min', f.minAmount)
    put('max', f.maxAmount)
    setParams(p, { replace: true })
  }

  const ctx = useMemo(
    () => ({
      accounts: new Map(accounts.map((a) => [a.id, a])),
      categories: new Map(categories.map((c) => [c.id, c])),
      tags: new Map(tags.map((tg) => [tg.id, tg])),
      categoryName: catName,
    }),
    [accounts, categories, tags, catName],
  )

  const filtered = useMemo(() => filterTransactions(txs, filter, ctx), [txs, filter, ctx])
  const totals = useMemo(() => {
    let spent = 0
    let income = 0
    for (const tx of filtered) {
      if (!countsInStats(tx)) continue
      const v = toUAH(tx, rates)
      if (v === null) continue
      if (tx.type === 'expense') spent += v
      else if (tx.type === 'income') income += v
    }
    return { spent, income }
  }, [filtered, rates])

  // the account has its own switch at the top, so it isn't counted as a filter here
  const count = activeFilterCount({ ...filter, accountId: undefined })
  const money = (v: number) =>
    hide ? '••••' : formatMoney(v, 'UAH', { lang: i18n.language, compactZeroFraction: true })

  return (
    <Page
      title={t('transactions.title')}
      action={
        <AccountSwitch
          value={filter.accountId}
          onChange={(id) => setFilter({ ...filter, accountId: id })}
        />
      }
    >
      <div className="mx-auto flex max-w-3xl flex-col gap-4">
        <div className="flex gap-2">
          <label className="glass flex min-h-12 flex-1 items-center gap-2 rounded-2xl px-3">
            <Search size={18} className="shrink-0 text-muted" aria-hidden />
            <input
              type="search"
              value={filter.text ?? ''}
              onChange={(e) => setFilter({ ...filter, text: e.target.value })}
              placeholder={t('transactions.search')}
              aria-label={t('transactions.search')}
              className="min-w-0 flex-1 bg-transparent text-[15px] outline-none placeholder:text-muted/80"
            />
            {filter.text && (
              <button
                type="button"
                aria-label={t('common.clear')}
                onClick={() => setFilter({ ...filter, text: '' })}
              >
                <X size={18} className="text-muted" />
              </button>
            )}
          </label>
          <button
            type="button"
            onClick={() => setFilterOpen(true)}
            aria-label={t('filters.title')}
            className={`glass relative grid size-12 shrink-0 place-items-center rounded-2xl ${count ? 'text-lavender' : ''}`}
          >
            <SlidersHorizontal size={20} />
            {count > 0 && (
              <span className="absolute -top-1 -right-1 grid size-5 place-items-center rounded-full bg-accent text-[11px] font-bold text-accent-contrast">
                {count}
              </span>
            )}
          </button>
        </div>

        {count > 0 && (
          <button
            type="button"
            onClick={() => setFilter({ text: filter.text, accountId: filter.accountId })}
            className="self-start text-sm font-medium text-lavender"
          >
            {t('filters.resetAll')}
          </button>
        )}

        {txs.length === 0 ? (
          <EmptyState
            icon={ReceiptText}
            title={t('home.noTransactions')}
            text={t('transactions.emptyReal')}
          />
        ) : (
          <>
            <GlassCard className="flex justify-around py-3 text-center">
              <div>
                <p className="text-xs text-muted">{t('transactions.spent')}</p>
                <p className="tabular font-semibold">{money(totals.spent)}</p>
              </div>
              <div className="w-px bg-line" />
              <div>
                <p className="text-xs text-muted">{t('transactions.earned')}</p>
                <p className="tabular font-semibold text-income">{money(totals.income)}</p>
              </div>
              <div className="w-px bg-line" />
              <div>
                <p className="text-xs text-muted">{t('transactions.count')}</p>
                <p className="tabular font-semibold">{filtered.length}</p>
              </div>
            </GlassCard>
            {filtered.length === 0 ? (
              <p className="py-10 text-center text-muted">{t('transactions.nothingFound')}</p>
            ) : (
              <GlassCard padded={false} className="p-2">
                <TransactionList txs={filtered} ctx={ctx} />
              </GlassCard>
            )}
          </>
        )}
      </div>
      <FilterSheet
        open={filterOpen}
        onClose={() => setFilterOpen(false)}
        value={filter}
        onApply={setFilter}
        resultCount={(f) => filterTransactions(txs, f, ctx).length}
      />
    </Page>
  )
}
