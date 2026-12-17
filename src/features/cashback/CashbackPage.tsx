import { format } from 'date-fns'
import { ArrowDownToLine, BadgePercent, Settings2 } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useAccounts, useCategories, useTransactions } from '../../shared/data/hooks'
import { db } from '../../shared/db/db'
import { useSetting } from '../../shared/db/settings'
import type { Account, Transaction } from '../../shared/db/types'
import { dfLocale } from '../../shared/lib/dates'
import { haptic } from '../../shared/lib/haptic'
import { formatMoney, parseAmount, toMajor } from '../../shared/lib/money'
import { convert } from '../../shared/lib/rates'
import { usePrefs } from '../../shared/prefs/store'
import { Chip, IconBadge, Label, PrimaryButton, TextField } from '../../shared/ui/Field'
import { GlassCard, SectionTitle } from '../../shared/ui/GlassCard'
import { Money } from '../../shared/ui/Money'
import { Page } from '../../shared/ui/Page'
import { Sheet } from '../../shared/ui/Sheet'
import { toast } from '../../shared/ui/Toast'
import { useRates } from '../rates/useRates'
import { afterTax, cashbackByCard, DEFAULT_MIN, type CashbackState } from './calc'

const str = (minor: number, cur: string) => String(toMajor(minor, cur)).replace('.', ',')
const pct = (s: string) => {
  const v = Number(s.replace(',', '.'))
  return Number.isFinite(v) ? Math.min(100, Math.max(0, v)) : 0
}

/** Ще → Кешбек: how much each card has collected, and taking it out (after tax). */
export function CashbackPage() {
  const { t, i18n } = useTranslation()
  const lang = i18n.language
  const accounts = useAccounts()
  const txs = useTransactions()
  const categories = useCategories()
  const monoLinks = useSetting('mono.links')
  const { displayCurrency } = usePrefs()
  const { rates } = useRates()
  const [withdraw, setWithdraw] = useState<CashbackState | null>(null)
  const [setup, setSetup] = useState<CashbackState | null>(null)

  const cbCats = useMemo(
    () => new Set(categories.filter((c) => c.builtinKey === 'cashback').map((c) => c.id)),
    [categories],
  )
  const cards = useMemo(() => cashbackByCard(accounts, txs, cbCats), [accounts, txs, cbCats])
  const linked = useMemo(
    () => new Set(Object.values(monoLinks).map((l) => l.accountId)),
    [monoLinks],
  )
  const total = cards.reduce(
    (s, c) => s + (convert(c.available, c.account.currency, displayCurrency, rates) ?? 0),
    0,
  )
  const history = useMemo(
    () =>
      txs
        .filter((x) => !x.deletedAt && x.cashbackFrom)
        .sort((a, b) => b.date - a.date)
        .slice(0, 20),
    [txs],
  )
  const accName = (id: string) => accounts.find((a) => a.id === id)?.name ?? '—'
  const m = (v: number, cur: string) => <Money>{formatMoney(v, cur, { lang })}</Money>

  return (
    <Page title={t('cashback.title')} back="/more">
      <div className="mx-auto flex w-full max-w-2xl flex-col gap-5">
        <GlassCard className="flex items-center gap-3">
          <IconBadge icon={BadgePercent} color="#F59E0B" size={48} />
          <div className="min-w-0">
            <p className="text-sm text-muted">{t('cashback.total')}</p>
            <p className="tabular text-2xl font-bold text-income">{m(total, displayCurrency)}</p>
          </div>
        </GlassCard>

        {cards.length === 0 ? (
          <GlassCard className="text-sm leading-relaxed text-muted">
            {t('cashback.empty')}
          </GlassCard>
        ) : (
          <section className="flex flex-col gap-3">
            <SectionTitle>{t('cashback.byCard')}</SectionTitle>
            {cards.map((c) => {
              const a = c.account
              const share = Math.min(1, c.available / Math.max(1, c.min))
              const isMono = linked.has(a.id)
              return (
                <GlassCard key={a.id} className="flex flex-col gap-3">
                  <div className="flex items-center gap-3">
                    <IconBadge icon={a.icon} color={a.color} size={42} />
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-semibold">{a.name}</p>
                      <p className="text-xs leading-snug text-muted">
                        {t('cashback.earnedOf', {
                          earned: formatMoney(c.earned, a.currency, { lang }),
                          tax: c.tax,
                        })}
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="tabular text-lg font-bold text-income">
                        {m(c.available, a.currency)}
                      </p>
                    </div>
                  </div>
                  {!c.canWithdraw && (
                    <div>
                      <div className="h-2 overflow-hidden rounded-full bg-surface-2">
                        <div
                          className="h-full rounded-full bg-accent"
                          style={{ width: `${Math.round(share * 100)}%` }}
                        />
                      </div>
                      <p className="mt-1 text-xs text-muted">
                        {t('cashback.untilMin', {
                          left: formatMoney(c.min - c.available, a.currency, { lang }),
                          min: formatMoney(c.min, a.currency, { lang, compactZeroFraction: true }),
                        })}
                      </p>
                    </div>
                  )}
                  {isMono && <p className="text-xs text-muted">{t('cashback.monoHint')}</p>}
                  <div className="grid grid-cols-[1fr_auto] gap-2">
                    <PrimaryButton
                      disabled={!c.canWithdraw}
                      onClick={() => {
                        haptic(8)
                        setWithdraw(c)
                      }}
                    >
                      <ArrowDownToLine size={18} />
                      {t('cashback.withdraw')}
                    </PrimaryButton>
                    <button
                      type="button"
                      aria-label={t('cashback.setup')}
                      title={t('cashback.setup')}
                      onClick={() => setSetup(c)}
                      className="grid min-h-12 w-14 place-items-center rounded-2xl bg-surface-2/70 ring-1 ring-line"
                    >
                      <Settings2 size={18} />
                    </button>
                  </div>
                </GlassCard>
              )
            })}
          </section>
        )}

        {history.length > 0 && (
          <section className="flex flex-col gap-2">
            <SectionTitle>{t('cashback.history')}</SectionTitle>
            <GlassCard className="flex flex-col p-0">
              {history.map((h) => (
                <div
                  key={h.id}
                  className="flex items-center gap-3 border-b border-line px-4 py-3 last:border-0"
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">
                      {accName(h.cashbackFrom!)} → {accName(h.accountId)}
                    </p>
                    <p className="text-xs text-muted">
                      {format(h.date, 'd MMM yyyy', { locale: dfLocale(lang) })}
                    </p>
                  </div>
                  <p className="tabular font-semibold text-income">+{m(h.amount, h.currency)}</p>
                </div>
              ))}
            </GlassCard>
          </section>
        )}
        <p className="px-1 text-xs leading-relaxed text-muted">{t('cashback.how')}</p>
      </div>

      <WithdrawSheet
        state={withdraw}
        accounts={accounts.filter((a) => !a.archived && !a.deletedAt)}
        onClose={() => setWithdraw(null)}
      />
      <SetupSheet state={setup} onClose={() => setSetup(null)} />
    </Page>
  )
}

function WithdrawSheet({
  state,
  accounts,
  onClose,
}: {
  state: CashbackState | null
  accounts: Account[]
  onClose: () => void
}) {
  const { t, i18n } = useTranslation()
  const lang = i18n.language
  const categories = useCategories()
  const { rates } = useRates()
  const [to, setTo] = useState('')
  const [amount, setAmount] = useState('')
  const [tax, setTax] = useState('')
  const [remember, setRemember] = useState(true)
  const a = state?.account

  useEffect(() => {
    if (!state) return
    setTo(state.account.id)
    setAmount(str(state.available, state.account.currency))
    setTax(String(state.tax).replace('.', ','))
    setRemember(true)
  }, [state])

  if (!state || !a) return null
  const gross = parseAmount(amount || '0', a.currency) ?? 0
  const taxPct = pct(tax)
  const net = afterTax(gross, taxPct)
  const target = accounts.find((x) => x.id === to) ?? a
  const netInTarget =
    target.currency === a.currency ? net : convert(net, a.currency, target.currency, rates)
  const valid =
    gross > 0 &&
    gross <= state.available &&
    gross >= Math.min(state.min, state.available) &&
    netInTarget !== null

  const save = async () => {
    if (!valid || netInTarget === null) return
    const cat = categories.find((c) => c.builtinKey === 'cashback' && c.kind === 'income')
    await db.transactions.add({
      type: 'income',
      accountId: target.id,
      amount: netInTarget,
      currency: target.currency,
      ...(target.currency !== a.currency ? { fxRate: netInTarget / Math.max(1, net) } : {}),
      categoryId: cat?.id,
      tagIds: [],
      note: t('cashback.note', { card: a.name, tax: taxPct }),
      date: Date.now(),
      source: 'manual',
      cashbackFrom: a.id,
      cashbackGross: gross,
    } as unknown as Transaction)
    if (remember && taxPct !== (a.cashbackTax ?? 0))
      await db.accounts.update(a.id, { cashbackTax: taxPct })
    haptic(15)
    toast(t('cashback.done', { amount: formatMoney(netInTarget, target.currency, { lang }) }))
    onClose()
  }

  return (
    <Sheet open={!!state} onClose={onClose} title={t('cashback.withdrawFrom', { card: a.name })}>
      <form
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault()
          void save()
        }}
      >
        <TextField
          label={t('cashback.amount', { max: formatMoney(state.available, a.currency, { lang }) })}
          inputMode="decimal"
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
        />
        <div>
          <TextField
            label={t('cashback.taxPct')}
            inputMode="decimal"
            value={tax}
            onChange={(e) => setTax(e.target.value)}
            placeholder="0"
          />
          <label className="mt-2 flex items-center gap-2 px-1 text-sm text-muted">
            <input
              type="checkbox"
              checked={remember}
              onChange={(e) => setRemember(e.target.checked)}
              className="size-4 accent-[var(--accent)]"
            />
            {t('cashback.rememberTax')}
          </label>
        </div>
        <div>
          <Label>{t('cashback.to')}</Label>
          <div className="flex flex-wrap gap-2">
            {accounts.map((x) => (
              <Chip key={x.id} active={to === x.id} onClick={() => setTo(x.id)}>
                {x.name}
              </Chip>
            ))}
          </div>
        </div>
        <div className="flex flex-col gap-1 rounded-2xl bg-surface-2/60 p-3 text-sm ring-1 ring-line">
          <div className="flex justify-between">
            <span className="text-muted">{t('cashback.taxLine', { pct: taxPct })}</span>
            <span className="tabular text-expense">
              −<Money>{formatMoney(gross - net, a.currency, { lang })}</Money>
            </span>
          </div>
          <div className="flex justify-between font-semibold">
            <span>{t('cashback.youGet', { account: target.name })}</span>
            <span className="tabular text-income">
              +
              <Money>
                {netInTarget === null ? '—' : formatMoney(netInTarget, target.currency, { lang })}
              </Money>
            </span>
          </div>
        </div>
        {gross > state.available && <p className="text-sm text-expense">{t('cashback.tooMuch')}</p>}
        {gross > 0 && gross < Math.min(state.min, state.available) && (
          <p className="text-sm text-expense">
            {t('cashback.belowMin', { min: formatMoney(state.min, a.currency, { lang }) })}
          </p>
        )}
        <PrimaryButton type="submit" disabled={!valid}>
          <ArrowDownToLine size={18} />
          {t('cashback.withdraw')}
        </PrimaryButton>
      </form>
    </Sheet>
  )
}

/** per card: smallest withdrawal, tax, and fixing the amount to what the bank shows */
function SetupSheet({ state, onClose }: { state: CashbackState | null; onClose: () => void }) {
  const { t } = useTranslation()
  const [min, setMin] = useState('')
  const [tax, setTax] = useState('')
  const [exact, setExact] = useState('')

  useEffect(() => {
    if (!state) return
    setMin(str(state.min, state.account.currency))
    setTax(String(state.tax).replace('.', ','))
    setExact('')
  }, [state])

  if (!state) return null
  const a = state.account

  const save = async () => {
    const patch: Partial<Account> = {
      cashbackMin: parseAmount(min || '0', a.currency) ?? DEFAULT_MIN,
      cashbackTax: pct(tax),
    }
    const target = exact.trim() ? parseAmount(exact, a.currency) : null
    if (target !== null && target >= 0)
      patch.cashbackAdjust = (a.cashbackAdjust ?? 0) + (target - state.available)
    await db.accounts.update(a.id, patch)
    toast(t('common.saved'))
    onClose()
  }

  return (
    <Sheet open={!!state} onClose={onClose} title={t('cashback.setupOf', { card: a.name })}>
      <form
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault()
          void save()
        }}
      >
        <TextField
          label={t('cashback.min')}
          inputMode="decimal"
          value={min}
          onChange={(e) => setMin(e.target.value)}
        />
        <TextField
          label={t('cashback.taxPct')}
          inputMode="decimal"
          value={tax}
          onChange={(e) => setTax(e.target.value)}
          placeholder="0"
        />
        <TextField
          label={t('cashback.exact')}
          inputMode="decimal"
          value={exact}
          onChange={(e) => setExact(e.target.value)}
          placeholder={str(state.available, a.currency)}
        />
        <p className="-mt-2 px-1 text-xs text-muted">{t('cashback.exactHint')}</p>
        <PrimaryButton type="submit">{t('common.save')}</PrimaryButton>
      </form>
    </Sheet>
  )
}
