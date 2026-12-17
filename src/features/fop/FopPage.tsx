import { differenceInCalendarDays, format, startOfDay } from 'date-fns'
import { Briefcase, CheckCircle2, FileDown, Landmark, Settings2 } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { db } from '../../shared/db/db'
import { dfLocale } from '../../shared/lib/dates'
import { formatMoney } from '../../shared/lib/money'
import { IconBadge, ListRow, PrimaryButton } from '../../shared/ui/Field'
import { GlassCard, SectionTitle } from '../../shared/ui/GlassCard'
import { Money } from '../../shared/ui/Money'
import { Page } from '../../shared/ui/Page'
import { Switch } from '../../shared/ui/Switch'
import { toast } from '../../shared/ui/Toast'
import { downloadFile } from '../backup/backup'
import { epRate, incomeBookCsv, isFopIncome, type Obligation } from './calc'
import { FopSettingsSheet } from './FopSettingsSheet'
import { PaySheet } from './PaySheet'
import { useFop } from './useFop'
import { usePeriodLabel } from './labels'

/** Ще → ФОП: income and the group's limit, taxes to pay, deadlines, accounts, the income book. */
export function FopPage() {
  const { t, i18n } = useTranslation()
  const lang = i18n.language
  const [now] = useState(() => Date.now())
  const fop = useFop(now)
  const { s, plan, year, open, setAside } = fop
  const [settings, setSettings] = useState(false)
  const [pay, setPay] = useState<Obligation | null>(null)
  const periodLabel = usePeriodLabel()
  const m = (v: number) => <Money>{formatMoney(v, 'UAH', { lang })}</Money>
  const date = (ms: number) => format(ms, 'd MMMM', { locale: dfLocale(lang) })

  if (!s.enabled)
    return (
      <Page title={t('fop.title')} back="/more">
        <div className="mx-auto flex w-full max-w-2xl flex-col gap-5">
          <GlassCard className="flex flex-col gap-4">
            <div className="flex items-center gap-3">
              <IconBadge icon={Briefcase} color="#0EA5E9" size={48} />
              <p className="text-sm leading-relaxed text-muted">{t('fop.intro')}</p>
            </div>
            <PrimaryButton onClick={() => setSettings(true)}>{t('fop.enable')}</PrimaryButton>
          </GlassCard>
          <p className="px-1 text-xs leading-relaxed text-muted">{t('fop.note')}</p>
        </div>
        <FopSettingsSheet open={settings} onClose={() => setSettings(false)} />
      </Page>
    )

  const fopAccounts = fop.accounts.filter((a) => !a.deletedAt && !a.archived)
  const incomes = fop.txs
    .filter(
      (x) =>
        !x.deletedAt &&
        x.type === 'income' &&
        fop.fopIds.has(x.accountId) &&
        new Date(x.date).getFullYear() === year.year &&
        !x.debtId &&
        !x.loanId &&
        !x.cashbackFrom,
    )
    .sort((a, b) => b.date - a.date)
  const paidThisYear = plan.obligations.filter(
    (o) => o.status === 'paid' && new Date(o.due).getFullYear() >= year.year,
  )
  const today = startOfDay(now).getTime()
  const deadlines = [
    ...plan.obligations
      .filter((o) => o.status !== 'paid' && o.due >= today)
      .map((o) => ({
        id: o.id,
        due: o.due,
        title: `${t(`fop.kind.${o.kind}`)} · ${periodLabel(o)}`,
      })),
    ...plan.declarations
      .filter((d) => d.due >= today)
      .map((d) => ({
        id: d.id,
        due: d.due,
        title: d.quarter
          ? t('fop.declQuarter', { period: periodLabel(d) })
          : t('fop.declYear', { year: d.year }),
      })),
  ]
    .sort((a, b) => a.due - b.due)
    .slice(0, 6)

  const pct = Math.round(year.used * 100)
  const bar = Math.min(100, pct)
  const exportBook = (y: number) => {
    const csv = incomeBookCsv({
      txs: fop.txs,
      accounts: fop.accounts,
      fopAccounts: fop.fopIds,
      rates: fop.rates,
      year: y,
      headers: t('fop.bookHeaders').split(';'),
    })
    downloadFile(`${t('fop.bookFile')}-${y}.csv`, csv, 'text/csv;charset=utf-8')
    toast(t('fop.bookDone'))
  }

  return (
    <Page
      title={t('fop.title')}
      back="/more"
      action={
        <button
          type="button"
          aria-label={t('fop.settings')}
          onClick={() => setSettings(true)}
          className="glass grid size-12 place-items-center rounded-2xl text-lavender"
        >
          <Settings2 size={22} />
        </button>
      }
    >
      <div className="mx-auto flex w-full max-w-2xl flex-col gap-5">
        {/* the year: income against the group's limit */}
        <GlassCard className="flex flex-col gap-3">
          <div className="flex items-center gap-3">
            <IconBadge icon={Briefcase} color="#0EA5E9" size={44} />
            <div className="min-w-0 flex-1">
              <p className="text-sm text-muted">{t('fop.income', { year: year.year })}</p>
              <p className="tabular text-2xl font-bold">{m(year.income)}</p>
            </div>
            <span className="rounded-full bg-surface-2/80 px-3 py-1 text-xs font-medium ring-1 ring-line">
              {t('fop.summaryGroup', {
                n: s.group,
                rate: s.group === 3 ? t('fop.ratePct', { pct: epRate(s) }) : t('fop.rateFixed'),
              })}
            </span>
          </div>
          <div>
            <div className="h-2.5 overflow-hidden rounded-full bg-surface-2">
              <div
                className={`h-full rounded-full ${pct >= 100 ? 'bg-expense' : pct >= 80 ? 'bg-[#F59E0B]' : 'bg-accent'}`}
                style={{ width: `${bar}%` }}
              />
            </div>
            <div className="mt-1.5 flex justify-between gap-2 text-xs text-muted">
              <span>
                {t('fop.limit', {
                  limit: formatMoney(year.limit, 'UAH', { lang, compactZeroFraction: true }),
                })}
              </span>
              <span className="tabular">{pct} %</span>
            </div>
          </div>
          {year.excess > 0 ? (
            <p className="rounded-xl bg-expense/10 px-3 py-2 text-sm text-expense ring-1 ring-expense/30">
              {t('fop.limitOver', {
                excess: formatMoney(year.excess, 'UAH', { lang }),
                tax: formatMoney(year.excessTax, 'UAH', { lang }),
              })}
            </p>
          ) : pct >= 80 ? (
            <p className="rounded-xl bg-[#F59E0B]/10 px-3 py-2 text-sm text-[#F59E0B] ring-1 ring-[#F59E0B]/30">
              {t('fop.limitNear', { pct })}
            </p>
          ) : (
            <p className="text-xs text-muted">
              {t('fop.limitLeft', { left: formatMoney(year.limit - year.income, 'UAH', { lang }) })}
            </p>
          )}
          {!year.params.known && (
            <p className="text-xs text-muted">{t('fop.paramsUnknown', { year: year.year })}</p>
          )}
        </GlassCard>

        {/* what to pay now */}
        <section className="flex flex-col gap-2">
          <SectionTitle>{t('fop.toPay')}</SectionTitle>
          {open.length === 0 ? (
            <GlassCard className="flex items-center gap-3 text-sm text-muted">
              <CheckCircle2 size={20} className="shrink-0 text-income" aria-hidden />
              {t('fop.nothingToPay')}
            </GlassCard>
          ) : (
            <>
              <GlassCard className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="font-medium">{t('fop.setAside')}</p>
                  <p className="text-xs text-muted">{t('fop.setAsideHint')}</p>
                </div>
                <p className="tabular text-xl font-bold text-expense">{m(setAside)}</p>
              </GlassCard>
              <GlassCard padded={false} className="flex flex-col p-2">
                {open.map((o) => {
                  const left = o.amount - o.paid
                  const days = differenceInCalendarDays(o.due, today)
                  const when =
                    o.status === 'overdue'
                      ? t('fop.overdue')
                      : days === 0
                        ? t('fop.dueToday')
                        : `${t('fop.dueBy', { date: date(o.due) })} · ${t('fop.daysLeft', { n: days })}`
                  return (
                    <div key={o.id} className="flex items-center gap-3 px-2 py-2.5">
                      <IconBadge
                        icon={Landmark}
                        color={o.status === 'overdue' ? '#EF4444' : '#0EA5E9'}
                        size={38}
                      />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium">
                          {t(`fop.kind.${o.kind}`)} · {periodLabel(o)}
                        </p>
                        <p
                          className={`truncate text-xs ${o.status === 'overdue' ? 'text-expense' : 'text-muted'}`}
                        >
                          {when}
                          {o.paid > 0 &&
                            ` · ${t('fop.paidPart', { paid: formatMoney(o.paid, 'UAH', { lang }), amount: formatMoney(o.amount, 'UAH', { lang }) })}`}
                        </p>
                      </div>
                      <div className="flex flex-col items-end gap-1">
                        <p className="tabular text-sm font-semibold">{m(left)}</p>
                        <button
                          type="button"
                          onClick={() => setPay(o)}
                          className="min-h-8 rounded-full bg-accent/15 px-3 text-xs font-semibold text-lavender hover:bg-accent/25"
                        >
                          {t('fop.pay')}
                        </button>
                      </div>
                    </div>
                  )
                })}
              </GlassCard>
            </>
          )}
        </section>

        {deadlines.length > 0 && (
          <section className="flex flex-col gap-2">
            <SectionTitle>{t('fop.deadlines')}</SectionTitle>
            <GlassCard padded={false} className="flex flex-col p-2">
              {deadlines.map((d) => (
                <div key={d.id} className="flex items-center gap-3 px-2 py-2">
                  <span className="w-16 shrink-0 text-sm font-semibold text-lavender">
                    {format(d.due, 'd MMM', { locale: dfLocale(lang) })}
                  </span>
                  <span className="min-w-0 flex-1 truncate text-sm">{d.title}</span>
                </div>
              ))}
            </GlassCard>
          </section>
        )}

        {/* which accounts are the business's */}
        <section className="flex flex-col gap-2">
          <SectionTitle>{t('fop.accounts')}</SectionTitle>
          <GlassCard padded={false} className="flex flex-col p-2">
            {fopAccounts.map((a) => (
              <ListRow
                key={a.id}
                icon={<IconBadge icon={a.icon} color={a.color} size={36} />}
                title={a.name}
                subtitle={a.currency}
                chevron={false}
                right={
                  <Switch
                    checked={!!a.isFop}
                    onChange={(v) => void db.accounts.update(a.id, { isFop: v })}
                    label={a.name}
                  />
                }
              />
            ))}
          </GlassCard>
          <p className="px-1 text-xs text-muted">
            {fop.fopIds.size === 0 ? t('fop.noAccounts') : t('fop.accountsHint')}
          </p>
        </section>

        {/* incomes of the year, with a switch for the ones that are not business income */}
        <section className="flex flex-col gap-2">
          <SectionTitle>{t('fop.incomes')}</SectionTitle>
          {incomes.length === 0 ? (
            <GlassCard className="text-sm text-muted">{t('fop.noIncomes')}</GlassCard>
          ) : (
            <>
              <GlassCard padded={false} className="flex flex-col p-2">
                {incomes.slice(0, 30).map((x) => (
                  <ListRow
                    key={x.id}
                    title={
                      <span className="tabular">
                        <Money>{formatMoney(x.amount, x.currency, { lang })}</Money>
                      </span>
                    }
                    subtitle={[format(x.date, 'd MMM', { locale: dfLocale(lang) }), x.note]
                      .filter(Boolean)
                      .join(' · ')}
                    chevron={false}
                    right={
                      <Switch
                        checked={isFopIncome(x, fop.fopIds)}
                        onChange={(v) => void db.transactions.update(x.id, { fopExclude: !v })}
                        label={t('fop.countIncome')}
                      />
                    }
                  />
                ))}
              </GlassCard>
              <p className="px-1 text-xs text-muted">{t('fop.incomesHint')}</p>
            </>
          )}
        </section>

        {paidThisYear.length > 0 && (
          <section className="flex flex-col gap-2">
            <SectionTitle>{t('fop.paidList')}</SectionTitle>
            <GlassCard padded={false} className="flex flex-col p-2">
              {paidThisYear
                .slice()
                .reverse()
                .map((o) => (
                  <div key={o.id} className="flex items-center gap-3 px-2 py-2">
                    <CheckCircle2 size={18} className="shrink-0 text-income" aria-hidden />
                    <span className="min-w-0 flex-1 truncate text-sm">
                      {t(`fop.kind.${o.kind}`)} · {periodLabel(o)}
                    </span>
                    <span className="tabular text-sm text-muted">{m(o.paid)}</span>
                  </div>
                ))}
            </GlassCard>
          </section>
        )}

        <section className="flex flex-col gap-2">
          <SectionTitle>{t('fop.book')}</SectionTitle>
          <div className="grid grid-cols-2 gap-2">
            {[year.year, year.year - 1].map((y) => (
              <PrimaryButton key={y} tone="ghost" onClick={() => exportBook(y)}>
                <FileDown size={18} />
                {y}
              </PrimaryButton>
            ))}
          </div>
        </section>

        <p className="px-1 text-xs leading-relaxed text-muted">{t('fop.note')}</p>
      </div>

      <FopSettingsSheet open={settings} onClose={() => setSettings(false)} />
      <PaySheet obligation={pay} onClose={() => setPay(null)} />
    </Page>
  )
}
