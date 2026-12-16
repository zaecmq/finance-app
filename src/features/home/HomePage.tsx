import { motion } from 'motion/react'
import {
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowUpRight,
  ChevronDown,
  FlaskConical,
  Mic,
  PencilLine,
  Plus,
  SlidersHorizontal,
} from 'lucide-react'
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { haptic } from '../../shared/lib/haptic'
import { useAccountSheet, useQuickSheet, useTxSheet } from '../../app/nav'
import { UpcomingHomeCard } from '../payments/PaymentsPage'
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
import { formatMoney } from '../../shared/lib/money'
import { convert } from '../../shared/lib/rates'
import { usePrefs } from '../../shared/prefs/store'
import { IconBadge, PrimaryButton } from '../../shared/ui/Field'
import { GlassCard, SectionTitle } from '../../shared/ui/GlassCard'
import { Page } from '../../shared/ui/Page'
import { RoundAction } from '../../shared/ui/RoundAction'
import { Segmented } from '../../shared/ui/Segmented'
import { toast } from '../../shared/ui/Toast'
import { totalIn } from '../accounts/balances'
import { IncludeInTotalSheet } from '../accounts/IncludeInTotalSheet'
import { fillDemoData } from '../backup/demo'
import { InsightsCarousel } from '../insights/InsightsCarousel'
import { SavingsHomeCard } from '../savings/SavingsHomeCard'
import { useRates } from '../rates/useRates'
import { SyncStatus } from '../monobank/SyncStatus'
import { speechSupported } from '../voice/useSpeech'
import { AccountPickerSheet } from '../transactions/AccountSwitch'
import { TransactionRow } from '../transactions/TransactionList'
import { Money, maskText } from '../../shared/ui/Money'
import { HomeHare } from '../hare/HomeHare'
import { ChibiStrip } from '../chibi/ChibiStrip'

const seeAll = 'text-sm font-medium text-lavender'

export function HomePage() {
  const { t, i18n } = useTranslation()
  const lang = i18n.language
  const {
    hideAmounts,
    toggleHideAmounts,
    displayCurrency,
    setDisplayCurrency,
    displayCurrencies,
    homeAccountId,
    setHomeAccountId,
  } = usePrefs()
  const showTx = useTxSheet((s) => s.show)
  const showAccount = useAccountSheet((s) => s.show)
  const showQuick = useQuickSheet((s) => s.show)
  const ready = useDataReady()
  const allAccounts = useAccounts()
  const accounts = allAccounts.filter((a) => !a.archived)
  const txs = useTransactions()
  const categories = useCategories()
  const tags = useTags()
  const catName = useCategoryName()
  const balances = useBalances(allAccounts, txs)
  const chibiOn = usePrefs((s) => s.chibi)
  const { rates } = useRates()
  const [includeOpen, setIncludeOpen] = useState(false)
  const [pickOpen, setPickOpen] = useState(false)

  // which balance Home is about: the total (undefined) or one account
  const selected = homeAccountId ? accounts.find((a) => a.id === homeAccountId) : undefined
  const selId = selected?.id
  const shownTxs = selId
    ? txs.filter((tx) => tx.accountId === selId || tx.toAccountId === selId)
    : txs

  const { total, missing } = totalIn(displayCurrency, accounts, balances, rates)
  const selBalance = selected ? (balances.get(selected.id) ?? 0) : 0
  // the switch UAH/USD/EUR converts the account's money too; its own amount goes below
  const selConverted =
    selected && selected.currency !== displayCurrency
      ? convert(selBalance, selected.currency, displayCurrency, rates)
      : null
  const fmt = (minor: number, cur: string = displayCurrency) =>
    formatMoney(minor, cur, { lang, compactZeroFraction: true })
  const money = (minor: number, cur?: string) => <Money>{fmt(minor, cur)}</Money>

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
        {/* Monobank import in progress / failed */}
        <div className="empty:hidden lg:col-span-2">
          <SyncStatus compact />
        </div>

        {/* Balance + actions */}
        <section className="relative flex flex-col items-center pt-4 pb-1 text-center lg:col-span-2 lg:pt-6">
          <HomeHare rates={rates} />
          <div className="mb-1 flex max-w-[calc(100%-136px)] items-center gap-1 text-sm text-muted">
            <button
              type="button"
              onClick={() => accounts.length && setPickOpen(true)}
              aria-label={t('home.pickBalance')}
              className="flex min-h-11 max-w-full items-center gap-1.5 rounded-full px-2 hover:text-text"
            >
              {selected && <IconBadge icon={selected.icon} color={selected.color} size={22} />}
              <span className="truncate">{selected?.name ?? t('home.totalBalance')}</span>
              {accounts.length > 0 && <ChevronDown size={16} className="shrink-0" aria-hidden />}
            </button>
          </div>
          {/* tap the amount to hide / show all sums (like Tonkeeper) */}
          <motion.button
            type="button"
            onClick={() => {
              haptic(8)
              toggleHideAmounts()
            }}
            aria-label={hideAmounts ? t('home.showAmounts') : t('home.hideAmounts')}
            title={hideAmounts ? t('home.showAmounts') : t('home.hideAmounts')}
            key={`${displayCurrency}-${hideAmounts}-${selId ?? 'all'}`}
            initial={{ opacity: 0, scale: 0.97 }}
            animate={{ opacity: 1, scale: 1 }}
            whileTap={{ scale: 0.97 }}
            className="tabular max-w-full cursor-pointer truncate rounded-2xl text-[48px] leading-none font-bold tracking-tight select-none sm:text-[64px]"
          >
            {selected
              ? selConverted !== null
                ? money(selConverted)
                : money(selBalance, selected.currency)
              : money(total)}
          </motion.button>
          {selected && selConverted !== null && (
            <p className="tabular mt-2 text-sm text-muted">
              {t('home.onAccount', {
                amount: maskText(hideAmounts, fmt(selBalance, selected.currency)),
              })}
            </p>
          )}
          {!selected && missing.length > 0 && (
            <p className="mt-2 text-xs text-muted">
              {t('home.missingRates', { list: missing.join(', ') })}
            </p>
          )}
          <div className="mt-5 w-56">
            <Segmented<string>
              size="sm"
              ariaLabel={t('home.displayCurrency')}
              value={displayCurrency}
              onChange={setDisplayCurrency}
              options={displayCurrencies.map((c) => ({ value: c, label: c }))}
            />
          </div>
          {chibiOn && (
            <div className="mt-3 w-full max-w-md">
              <ChibiStrip />
            </div>
          )}
          <div className={`${chibiOn ? 'mt-3' : 'mt-7'} flex gap-6 sm:gap-10`}>
            <RoundAction
              icon={ArrowUpRight}
              label={t('actions.expense')}
              tone="expense"
              onClick={() => showTx('expense', selId)}
            />
            <RoundAction
              icon={ArrowDownLeft}
              label={t('actions.income')}
              tone="income"
              onClick={() => showTx('income', selId)}
            />
            <RoundAction
              icon={ArrowLeftRight}
              label={t('actions.transfer')}
              onClick={() => showTx('transfer', selId)}
            />
          </div>
          {accounts.length > 0 && (
            <div className="glass mt-6 flex min-h-12 w-full max-w-sm items-center rounded-full pr-1 text-[15px] text-muted">
              <button
                type="button"
                onClick={() => showQuick()}
                className="flex min-h-12 min-w-0 flex-1 items-center gap-2.5 rounded-full pl-4 text-left transition-colors hover:text-text"
              >
                <PencilLine size={18} className="shrink-0 text-lavender" aria-hidden />
                <span className="truncate">{t('quick.homePlaceholder')}</span>
              </button>
              {speechSupported() && (
                <button
                  type="button"
                  onClick={() => showQuick('', true)}
                  aria-label={t('voice.say')}
                  className="grid size-10 shrink-0 place-items-center rounded-full bg-accent/15 text-lavender hover:bg-accent/25"
                >
                  <Mic size={18} />
                </button>
              )}
            </div>
          )}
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
                  onClick={() => setHomeAccountId(selId === a.id ? undefined : a.id)}
                  aria-pressed={selId === a.id}
                  className={`glass flex w-40 shrink-0 snap-start flex-col gap-3 rounded-3xl p-3.5 text-left transition-shadow ${
                    selId === a.id
                      ? 'outline-2 -outline-offset-2 outline-accent'
                      : a.includeInTotal
                        ? ''
                        : 'opacity-60'
                  }`}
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
            </div>
          </section>
        )}

        {/* Insights */}
        {shownTxs.length > 0 && (
          <section className="min-w-0 lg:col-span-2">
            <SectionTitle>{t('insights.title')}</SectionTitle>
            <InsightsCarousel key={selId ?? 'all'} accountId={selId} />
          </section>
        )}

        <UpcomingHomeCard />

        <SavingsHomeCard />

        {/* Recent transactions */}
        <section>
          <SectionTitle
            action={
              shownTxs.length > 0 && (
                <Link
                  to={selId ? `/transactions?account=${selId}` : '/transactions'}
                  className={seeAll}
                >
                  {t('common.all')}
                </Link>
              )
            }
          >
            {t('home.recent')}
          </SectionTitle>
          <GlassCard padded={false} className="p-2">
            {shownTxs.length === 0 ? (
              <p className="px-3 py-8 text-center text-sm text-muted">
                {t('home.noTransactionsHint')}
              </p>
            ) : (
              shownTxs.slice(0, 7).map((tx) => <TransactionRow key={tx.id} tx={tx} ctx={ctx} />)
            )}
          </GlassCard>
        </section>
      </div>
      <AccountPickerSheet
        open={pickOpen}
        onClose={() => setPickOpen(false)}
        value={selId}
        onChange={setHomeAccountId}
        title={t('home.pickBalance')}
        allLabel={t('home.totalBalance')}
        footer={
          <button
            type="button"
            onClick={() => {
              setPickOpen(false)
              setIncludeOpen(true)
            }}
            className="mt-3 flex min-h-12 w-full items-center gap-3 rounded-2xl px-3 text-left text-sm text-muted ring-1 ring-line hover:text-text"
          >
            <SlidersHorizontal size={18} className="shrink-0 text-lavender" aria-hidden />
            <span className="min-w-0 flex-1">{t('home.chooseBalance')}</span>
          </button>
        }
      />
      <IncludeInTotalSheet open={includeOpen} onClose={() => setIncludeOpen(false)} />
    </Page>
  )
}
