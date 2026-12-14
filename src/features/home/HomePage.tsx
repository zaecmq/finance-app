import { motion } from 'motion/react'
import {
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowUpRight,
  ChevronDown,
  Eye,
  EyeOff,
  FlaskConical,
  Plus,
  Sparkles,
} from 'lucide-react'
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useNavigate } from 'react-router-dom'
import { useAccountSheet, useTxSheet } from '../../app/nav'
import {
  useAccounts,
  useBalances,
  useCategories,
  useCategoryName,
  useDataReady,
  useTags,
  useTransactions,
} from '../../shared/data/hooks'
import { db } from '../../shared/db/db'
import { DISPLAY_CURRENCIES, formatMoney, type CurrencyCode } from '../../shared/lib/money'
import { usePrefs } from '../../shared/prefs/store'
import { IconBadge, PrimaryButton } from '../../shared/ui/Field'
import { GlassCard, SectionTitle } from '../../shared/ui/GlassCard'
import { Badge, Page } from '../../shared/ui/Page'
import { RoundAction } from '../../shared/ui/RoundAction'
import { Segmented } from '../../shared/ui/Segmented'
import { toast } from '../../shared/ui/Toast'
import { totalIn } from '../accounts/balances'
import { IncludeInTotalSheet } from '../accounts/IncludeInTotalSheet'
import { fillDemoData } from '../backup/demo'
import { InsightsCarousel } from '../insights/InsightsCarousel'
import { useRates } from '../rates/useRates'
import { TransactionRow } from '../transactions/TransactionList'

const seeAll = 'text-sm font-medium text-lavender'

export function HomePage() {
  const { t, i18n } = useTranslation()
  const lang = i18n.language
  const navigate = useNavigate()
  const { hideAmounts, toggleHideAmounts, displayCurrency, setDisplayCurrency } = usePrefs()
  const showTx = useTxSheet((s) => s.show)
  const showAccount = useAccountSheet((s) => s.show)
  const ready = useDataReady()
  const allAccounts = useAccounts()
  const accounts = allAccounts.filter((a) => !a.archived)
  const txs = useTransactions()
  const categories = useCategories()
  const tags = useTags()
  const catName = useCategoryName()
  const balances = useBalances(allAccounts, txs)
  const { rates } = useRates()
  const [includeOpen, setIncludeOpen] = useState(false)

  const { total, missing } = totalIn(displayCurrency, accounts, balances, rates)
  const money = (minor: number, cur: string = displayCurrency) =>
    hideAmounts ? '••••' : formatMoney(minor, cur, { lang, compactZeroFraction: true })

  const ctx = useMemo(
    () => ({
      accounts: new Map(allAccounts.map((a) => [a.id, a])),
      categories: new Map(categories.map((c) => [c.id, c])),
      tags: new Map(tags.map((tg) => [tg.id, tg])),
      categoryName: catName,
    }),
    [allAccounts, categories, tags, catName],
  )

  const noAccounts = ready && accounts.length === 0

  return (
    <Page>
      <div className="grid gap-6 lg:grid-cols-[1.15fr_1fr] lg:gap-x-6 [&>*]:min-w-0">
        {/* Balance + actions */}
        <section className="flex flex-col items-center pt-4 pb-1 text-center lg:col-span-2 lg:pt-6">
          <div className="mb-1 flex items-center gap-1 text-sm text-muted">
            <button
              type="button"
              onClick={() => accounts.length && setIncludeOpen(true)}
              className="flex min-h-11 items-center gap-1 rounded-full px-2 hover:text-text"
            >
              {t('home.totalBalance')}
              {accounts.length > 0 && <ChevronDown size={16} aria-hidden />}
            </button>
            <button
              type="button"
              onClick={toggleHideAmounts}
              aria-label={hideAmounts ? t('home.showAmounts') : t('home.hideAmounts')}
              className="grid size-11 place-items-center rounded-full hover:text-text"
            >
              {hideAmounts ? <EyeOff size={18} /> : <Eye size={18} />}
            </button>
          </div>
          <motion.p
            key={`${displayCurrency}-${hideAmounts}`}
            initial={{ opacity: 0, scale: 0.97 }}
            animate={{ opacity: 1, scale: 1 }}
            className="tabular max-w-full truncate text-[48px] leading-none font-bold tracking-tight sm:text-[64px]"
          >
            {money(total)}
          </motion.p>
          {missing.length > 0 && (
            <p className="mt-2 text-xs text-muted">
              {t('home.missingRates', { list: missing.join(', ') })}
            </p>
          )}
          <div className="mt-5 w-56">
            <Segmented<CurrencyCode>
              size="sm"
              ariaLabel={t('home.displayCurrency')}
              value={displayCurrency}
              onChange={setDisplayCurrency}
              options={DISPLAY_CURRENCIES.map((c) => ({ value: c, label: c }))}
            />
          </div>
          <div className="mt-7 flex gap-6 sm:gap-10">
            <RoundAction
              icon={ArrowUpRight}
              label={t('actions.expense')}
              tone="expense"
              onClick={() => showTx('expense')}
            />
            <RoundAction
              icon={ArrowDownLeft}
              label={t('actions.income')}
              tone="income"
              onClick={() => showTx('income')}
            />
            <RoundAction
              icon={ArrowLeftRight}
              label={t('actions.transfer')}
              onClick={() => showTx('transfer')}
            />
          </div>
        </section>

        {noAccounts && (
          <GlassCard strong className="flex flex-col gap-3 lg:col-span-2">
            <p className="text-lg font-semibold">{t('home.welcomeTitle')}</p>
            <p className="text-sm text-muted">{t('home.welcomeText')}</p>
            <div className="grid gap-2 sm:grid-cols-2">
              <PrimaryButton onClick={() => showAccount()}>
                <Plus size={20} />
                {t('accounts.new')}
              </PrimaryButton>
              <PrimaryButton
                tone="ghost"
                onClick={async () => {
                  await fillDemoData(db)
                  toast(t('data.demoAdded'))
                }}
              >
                <FlaskConical size={18} />
                {t('data.demo')}
              </PrimaryButton>
            </div>
          </GlassCard>
        )}

        {/* Accounts */}
        {accounts.length > 0 && (
          <section className="min-w-0 lg:col-span-2">
            <SectionTitle
              action={
                <Link to="/accounts" className={seeAll}>
                  {t('common.all')}
                </Link>
              }
            >
              {t('home.accounts')}
            </SectionTitle>
            <div className="-mx-4 flex snap-x gap-3 overflow-x-auto px-4 pb-1 sm:-mx-6 sm:px-6 lg:mx-0 lg:px-0">
              {accounts.map((a) => (
                <button
                  key={a.id}
                  type="button"
                  onClick={() => navigate(`/transactions?account=${a.id}`)}
                  className={`glass flex w-40 shrink-0 snap-start flex-col gap-3 rounded-3xl p-3.5 text-left ${a.includeInTotal ? '' : 'opacity-60'}`}
                >
                  <IconBadge icon={a.icon} color={a.color} size={36} />
                  <span className="min-w-0">
                    <span className="block truncate text-sm text-muted">{a.name}</span>
                    <span className="tabular block truncate text-lg font-bold tracking-tight">
                      {money(balances.get(a.id) ?? 0, a.currency)}
                    </span>
                  </span>
                </button>
              ))}
              <button
                type="button"
                onClick={() => showAccount()}
                aria-label={t('accounts.new')}
                className="flex w-24 shrink-0 flex-col items-center justify-center gap-2 rounded-3xl border border-dashed border-line text-muted hover:text-text"
              >
                <Plus size={22} />
                <span className="text-xs">{t('accounts.add')}</span>
              </button>
            </div>
          </section>
        )}

        {/* Insights */}
        {txs.length > 0 && (
          <section className="min-w-0 lg:col-span-2">
            <SectionTitle>{t('insights.title')}</SectionTitle>
            <InsightsCarousel />
          </section>
        )}

        {/* Live savings (Phase 3) */}
        <section>
          <SectionTitle
            action={
              <span className="flex items-center gap-1.5 text-xs font-medium text-income">
                <span className="relative flex size-2">
                  <span className="absolute inline-flex size-full animate-ping rounded-full bg-income opacity-60 motion-reduce:hidden" />
                  <span className="relative inline-flex size-2 rounded-full bg-income" />
                </span>
                {t('home.live')}
              </span>
            }
          >
            {t('home.savingsLive')}
          </SectionTitle>
          <GlassCard strong className="relative overflow-hidden">
            <div className="pointer-events-none absolute -top-16 -right-10 size-44 rounded-full bg-accent/25 blur-3xl" />
            <div className="relative flex items-start justify-between gap-4">
              <div>
                <p className="tabular text-3xl font-bold tracking-tight">{money(0)}</p>
                <p className="mt-1 text-sm text-muted">
                  {t('home.nextPayout')}: <span className="text-text">—</span>
                </p>
              </div>
              <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-accent/20 text-lavender">
                <Sparkles size={20} aria-hidden />
              </span>
            </div>
            <p className="relative mt-4 text-sm text-muted">{t('home.noPayouts')}</p>
            <div className="relative mt-3">
              <Badge>{t('common.comingIn', { phase: 3 })}</Badge>
            </div>
          </GlassCard>
        </section>

        {/* Recent transactions */}
        <section>
          <SectionTitle
            action={
              txs.length > 0 && (
                <Link to="/transactions" className={seeAll}>
                  {t('common.all')}
                </Link>
              )
            }
          >
            {t('home.recent')}
          </SectionTitle>
          <GlassCard padded={false} className="p-2">
            {txs.length === 0 ? (
              <p className="px-3 py-8 text-center text-sm text-muted">
                {t('home.noTransactionsHint')}
              </p>
            ) : (
              txs.slice(0, 7).map((tx) => <TransactionRow key={tx.id} tx={tx} ctx={ctx} />)
            )}
          </GlassCard>
        </section>
      </div>
      <IncludeInTotalSheet open={includeOpen} onClose={() => setIncludeOpen(false)} />
    </Page>
  )
}
