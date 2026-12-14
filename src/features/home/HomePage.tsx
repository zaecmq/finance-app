import { motion } from 'motion/react'
import {
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowUpRight,
  Eye,
  EyeOff,
  ReceiptText,
  Sparkles,
  WalletCards,
} from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { DISPLAY_CURRENCIES, formatMoney, type CurrencyCode } from '../../shared/lib/money'
import { usePrefs } from '../../shared/prefs/store'
import { GlassCard, SectionTitle } from '../../shared/ui/GlassCard'
import { Badge, Page } from '../../shared/ui/Page'
import { RoundAction } from '../../shared/ui/RoundAction'
import { Segmented } from '../../shared/ui/Segmented'
import { useAddSheet } from '../../app/nav'

export function HomePage() {
  const { t, i18n } = useTranslation()
  const { hideAmounts, toggleHideAmounts, displayCurrency, setDisplayCurrency } = usePrefs()
  const showAdd = useAddSheet((s) => s.show)

  // Phase 0: no data yet — totals are zero. Real sums arrive in Phase 1.
  const total = 0
  const money = (minor: number, cur: string = displayCurrency) =>
    hideAmounts
      ? '••••'
      : formatMoney(minor, cur, { lang: i18n.language, compactZeroFraction: true })

  return (
    <Page>
      <div className="grid gap-5 lg:grid-cols-[1.15fr_1fr] lg:gap-6">
        {/* Balance + actions */}
        <section className="flex flex-col items-center pt-4 pb-2 text-center lg:col-span-2 lg:pt-6">
          <div className="mb-1 flex items-center gap-1 text-sm text-muted">
            {t('home.totalBalance')}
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
            className="tabular text-[52px] leading-none font-bold tracking-tight sm:text-[64px]"
          >
            {money(total)}
          </motion.p>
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
              onClick={() => showAdd('expense')}
            />
            <RoundAction
              icon={ArrowDownLeft}
              label={t('actions.income')}
              tone="income"
              onClick={() => showAdd('income')}
            />
            <RoundAction
              icon={ArrowLeftRight}
              label={t('actions.transfer')}
              onClick={() => showAdd('transfer')}
            />
          </div>
        </section>

        <div className="flex flex-col gap-5">
          {/* Accounts */}
          <section>
            <SectionTitle>{t('home.accounts')}</SectionTitle>
            <GlassCard className="flex items-center gap-4">
              <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-accent/15 text-lavender">
                <WalletCards size={22} aria-hidden />
              </span>
              <div className="min-w-0 flex-1">
                <p className="font-medium">{t('home.noAccounts')}</p>
                <div className="mt-1.5">
                  <Badge>{t('common.comingIn', { phase: 1 })}</Badge>
                </div>
              </div>
            </GlassCard>
          </section>

          {/* Live savings */}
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
              <div className="pointer-events-none absolute -top-16 -right-10 size-44 rounded-full bg-accent/30 blur-3xl" />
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
        </div>

        {/* Recent transactions */}
        <section>
          <SectionTitle>{t('home.recent')}</SectionTitle>
          <GlassCard className="flex flex-col items-center gap-3 py-10 text-center">
            <span className="grid size-14 place-items-center rounded-2xl bg-accent/15 text-lavender">
              <ReceiptText size={26} aria-hidden />
            </span>
            <p className="font-medium">{t('home.noTransactions')}</p>
            <Badge>{t('common.comingIn', { phase: 1 })}</Badge>
          </GlassCard>
        </section>
      </div>
    </Page>
  )
}
