import { useLiveQuery } from 'dexie-react-hooks'
import {
  Check,
  ExternalLink,
  Hourglass,
  PiggyBank,
  Plus,
  ShoppingBag,
  Trash2,
  Undo2,
  X,
} from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useTxSheet } from '../../app/nav'
import { useAccounts, useCategories, useTransactions } from '../../shared/data/hooks'
import { db } from '../../shared/db/db'
import { setSetting, useSetting } from '../../shared/db/settings'
import { haptic } from '../../shared/lib/haptic'
import { formatMoney, parseAmount, toMajor } from '../../shared/lib/money'
import { convert } from '../../shared/lib/rates'
import { usePrefs } from '../../shared/prefs/store'
import { ConfirmSheet } from '../../shared/ui/Confirm'
import { Chip, Label, PrimaryButton, TextField } from '../../shared/ui/Field'
import { GlassCard, SectionTitle } from '../../shared/ui/GlassCard'
import { Page } from '../../shared/ui/Page'
import { Segmented } from '../../shared/ui/Segmented'
import { Sheet } from '../../shared/ui/Sheet'
import { toast } from '../../shared/ui/Toast'
import { useRates } from '../rates/useRates'
import { avgMonthly, coolingFor, funCategoryIds, isCooling, wishCost } from './calc'
import type { Wish } from './types'
import { Money, maskText } from '../../shared/ui/Money'

const CURRENCIES = ['UAH', 'USD', 'EUR']
const THRESHOLDS = [0, 50_000, 100_000, 200_000, 500_000]
const HOURS_PER_MONTH = 160
const moneyStr = (minor: number, cur: string) => String(toMajor(minor, cur)).replace('.', ',')

/** Ticks every 30 s so cooling timers count down. */
function useNow(step = 30_000) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), step)
    return () => clearInterval(id)
  }, [step])
  return now
}

export function WishlistPage() {
  const { t, i18n } = useTranslation()
  const lang = i18n.language
  const hide = usePrefs((s) => s.hideAmounts)
  const now = useNow()
  const { rates } = useRates()
  const txs = useTransactions()
  const categories = useCategories()
  const accounts = useAccounts()
  const showDraft = useTxSheet((s) => s.showDraft)
  const lastAccountId = useSetting('tx.lastAccountId')
  const threshold = useSetting('wishlist.threshold')
  const hourRate = useSetting('wishlist.hourRate')
  const wishes =
    useLiveQuery(async () => (await db.wishlist.toArray()).filter((w) => !w.deletedAt)) ?? []
  const [form, setForm] = useState<{ id: string | null } | null>(null)
  const [showDone, setShowDone] = useState(false)
  const [rateInput, setRateInput] = useState<string | null>(null)

  const fmt = (v: number, cur = 'UAH') => formatMoney(v, cur, { lang, compactZeroFraction: true })
  const m = (...a: Parameters<typeof fmt>) => <Money>{fmt(...a)}</Money>
  const ms = (...a: Parameters<typeof fmt>) => maskText(hide, fmt(...a))
  const uah = (w: Pick<Wish, 'price' | 'currency'>) =>
    convert(w.price, w.currency, 'UAH', rates) ?? 0

  const fun = useMemo(() => funCategoryIds(categories), [categories])
  const funPerMonth = useMemo(
    () =>
      avgMonthly(
        txs,
        rates,
        (tx) => tx.type === 'expense' && !!tx.categoryId && fun.has(tx.categoryId),
      ),
    [txs, rates, fun],
  )
  const incomePerMonth = useMemo(
    () => avgMonthly(txs, rates, (tx) => tx.type === 'income'),
    [txs, rates],
  )

  const active = wishes
    .filter((w) => w.status === 'wish')
    .sort((a, b) => a.priority - b.priority || (a.createdAt ?? 0) - (b.createdAt ?? 0))
  const done = wishes
    .filter((w) => w.status !== 'wish')
    .sort((a, b) => (b.doneAt ?? 0) - (a.doneAt ?? 0))
  const wantTotal = active.reduce((s, w) => s + uah(w), 0)
  const saved = wishes.filter((w) => w.status === 'dropped').reduce((s, w) => s + uah(w), 0)

  const buy = async (w: Wish) => {
    haptic()
    await db.wishlist.update(w.id, { status: 'bought', doneAt: Date.now() })
    // offer the expense, pre-filled: pick an account in the wish currency if there is one
    const live = accounts.filter((a) => !a.archived)
    const acc =
      live.find((a) => a.id === lastAccountId && a.currency === w.currency) ??
      live.find((a) => a.currency === w.currency && a.type !== 'cash') ??
      live.find((a) => a.id === lastAccountId) ??
      live[0]
    if (!acc) return
    const amount =
      acc.currency === w.currency
        ? w.price
        : (convert(w.price, w.currency, acc.currency, rates) ?? w.price)
    showDraft({
      text: w.name,
      type: 'expense',
      accountId: acc.id,
      amount,
      currency: acc.currency,
      note: w.name,
      date: Date.now(),
      words: [],
    })
  }

  const drop = async (w: Wish) => {
    await db.wishlist.update(w.id, { status: 'dropped', doneAt: Date.now() })
    toast(t('wishlist.droppedToast', { amount: ms(w.price, w.currency) }))
  }

  const left = (until: number) => {
    const min = Math.max(1, Math.ceil((until - now) / 60_000))
    const h = Math.floor(min / 60)
    return h ? t('wishlist.leftHM', { h, m: min % 60 }) : t('wishlist.leftM', { m: min })
  }

  return (
    <Page title={t('wishlist.title')} back="/more">
      <div className="grid gap-5 lg:grid-cols-[1.3fr_1fr] [&>*]:min-w-0">
        <div className="flex flex-col gap-5 lg:col-span-2">
          <GlassCard strong className="grid grid-cols-2 gap-3">
            <div>
              <p className="text-sm text-muted">{t('wishlist.want', { count: active.length })}</p>
              <p className="tabular text-xl font-bold">{m(wantTotal)}</p>
            </div>
            <div>
              <p className="text-sm text-muted">{t('wishlist.saved')}</p>
              <p className="tabular text-xl font-bold text-income">{m(saved)}</p>
            </div>
          </GlassCard>
        </div>

        <section className="flex flex-col gap-2">
          {active.length === 0 && (
            <GlassCard className="py-8 text-center text-sm text-muted">
              {t('wishlist.empty')}
            </GlassCard>
          )}
          {active.map((w) => {
            const cooling = isCooling(w, now)
            const c = wishCost(uah(w), hourRate, funPerMonth)
            return (
              <GlassCard key={w.id} padded={false} className="flex flex-col gap-3 p-3.5">
                <button
                  type="button"
                  onClick={() => setForm({ id: w.id })}
                  className="flex items-start gap-3 text-left"
                >
                  <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-accent/15 text-lavender">
                    <ShoppingBag size={20} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-semibold">{w.name}</span>
                    <span className="block text-sm text-muted">
                      {[
                        t(`wishlist.priority.${w.priority}`),
                        c.hours !== null &&
                          t('wishlist.hours', {
                            hours: c.hours.toLocaleString(lang, {
                              maximumFractionDigits: c.hours < 10 ? 1 : 0,
                            }),
                          }),
                        c.funShare !== null &&
                          t('wishlist.funShare', { pct: Math.round(c.funShare * 100) }),
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </span>
                  </span>
                  <span className="tabular shrink-0 font-bold">{m(w.price, w.currency)}</span>
                </button>
                {w.note && <p className="text-sm text-muted">{w.note}</p>}
                <div className="flex gap-2">
                  {w.link && (
                    <a
                      href={w.link}
                      target="_blank"
                      rel="noreferrer noopener"
                      aria-label={t('wishlist.open')}
                      className="grid size-12 shrink-0 place-items-center rounded-2xl bg-surface-2/70 ring-1 ring-line"
                    >
                      <ExternalLink size={18} />
                    </a>
                  )}
                  <button
                    type="button"
                    onClick={() => void drop(w)}
                    className="flex min-h-12 flex-1 items-center justify-center gap-2 rounded-2xl bg-surface-2/70 text-sm font-medium ring-1 ring-line"
                  >
                    <X size={18} />
                    {t('wishlist.drop')}
                  </button>
                  <button
                    type="button"
                    disabled={cooling}
                    onClick={() => void buy(w)}
                    className="flex min-h-12 flex-[1.3] items-center justify-center gap-2 rounded-2xl bg-accent px-2 text-sm font-semibold text-white disabled:bg-surface-2 disabled:text-muted disabled:ring-1 disabled:ring-line"
                  >
                    {cooling ? <Hourglass size={18} /> : <Check size={18} />}
                    {cooling ? left(w.coolingUntil!) : t('wishlist.buy')}
                  </button>
                </div>
              </GlassCard>
            )
          })}
          <button
            type="button"
            onClick={() => setForm({ id: null })}
            className="flex min-h-12 items-center justify-center gap-2 rounded-2xl border border-dashed border-line text-sm font-medium text-lavender hover:bg-surface-2/40"
          >
            <Plus size={18} />
            {t('wishlist.add')}
          </button>

          {done.length > 0 && (
            <button
              type="button"
              onClick={() => setShowDone((v) => !v)}
              className="mt-2 min-h-11 text-sm font-medium text-muted"
            >
              {showDone ? t('wishlist.hideDone') : t('wishlist.showDone', { count: done.length })}
            </button>
          )}
          {showDone &&
            done.map((w) => (
              <div
                key={w.id}
                className="flex min-h-14 items-center gap-3 rounded-2xl px-2 opacity-70"
              >
                <span
                  className={`grid size-10 place-items-center rounded-2xl ${w.status === 'dropped' ? 'bg-income/15 text-income' : 'bg-surface-2 text-muted'}`}
                >
                  {w.status === 'dropped' ? <PiggyBank size={18} /> : <ShoppingBag size={18} />}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">{w.name}</span>
                  <span className="block text-sm text-muted">
                    {w.status === 'dropped' ? t('wishlist.dropped') : t('wishlist.bought')}
                  </span>
                </span>
                <span className="tabular text-sm font-semibold">{m(w.price, w.currency)}</span>
                <button
                  type="button"
                  aria-label={t('wishlist.restore')}
                  title={t('wishlist.restore')}
                  onClick={() =>
                    void db.wishlist.update(w.id, {
                      status: 'wish',
                      doneAt: null,
                      coolingUntil: null,
                    })
                  }
                  className="grid size-10 place-items-center rounded-full text-muted hover:bg-surface-2"
                >
                  <Undo2 size={18} />
                </button>
              </div>
            ))}
        </section>

        <div className="flex flex-col gap-5">
          <section>
            <SectionTitle>{t('wishlist.rule')}</SectionTitle>
            <GlassCard className="flex flex-col gap-4">
              <p className="text-sm text-muted">{t('wishlist.ruleHint')}</p>
              <div>
                <Label>{t('wishlist.threshold')}</Label>
                <div className="flex flex-wrap gap-2">
                  {THRESHOLDS.map((v) => (
                    <Chip
                      key={v}
                      active={threshold === v}
                      onClick={() => void setSetting('wishlist.threshold', v)}
                    >
                      {v === 0 ? t('wishlist.never') : t('wishlist.from', { amount: ms(v) })}
                    </Chip>
                  ))}
                </div>
              </div>
              <div>
                <TextField
                  label={t('wishlist.hourRate')}
                  value={rateInput ?? (hourRate ? moneyStr(hourRate, 'UAH') : '')}
                  onChange={(e) => setRateInput(e.target.value)}
                  onBlur={() => {
                    if (rateInput === null) return
                    void setSetting('wishlist.hourRate', parseAmount(rateInput || '0', 'UAH') ?? 0)
                    setRateInput(null)
                  }}
                  inputMode="decimal"
                  placeholder="0"
                />
                {incomePerMonth > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      const v = Math.round(incomePerMonth / HOURS_PER_MONTH)
                      void setSetting('wishlist.hourRate', v)
                      setRateInput(null)
                      toast(t('wishlist.rateSet', { amount: ms(v) }))
                    }}
                    className="mt-1 min-h-10 px-1 text-sm font-medium text-lavender"
                  >
                    {t('wishlist.fromIncome', { amount: ms(incomePerMonth) })}
                  </button>
                )}
              </div>
            </GlassCard>
          </section>
        </div>
      </div>
      <WishForm form={form} onClose={() => setForm(null)} wishes={wishes} />
    </Page>
  )
}

function WishForm({
  form,
  onClose,
  wishes,
}: {
  form: { id: string | null } | null
  onClose: () => void
  wishes: Wish[]
}) {
  const { t, i18n } = useTranslation()
  const { rates } = useRates()
  const threshold = useSetting('wishlist.threshold')
  const editing = wishes.find((w) => w.id === form?.id)
  const [name, setName] = useState('')
  const [price, setPrice] = useState('')
  const [currency, setCurrency] = useState('UAH')
  const [link, setLink] = useState('')
  const [note, setNote] = useState('')
  const [priority, setPriority] = useState<'1' | '2' | '3'>('2')
  const [confirmDelete, setConfirmDelete] = useState(false)

  useEffect(() => {
    if (!form) return
    setConfirmDelete(false)
    setName(editing?.name ?? '')
    setPrice(editing ? moneyStr(editing.price, editing.currency) : '')
    setCurrency(editing?.currency ?? 'UAH')
    setLink(editing?.link ?? '')
    setNote(editing?.note ?? '')
    setPriority(String(editing?.priority ?? 2) as '1' | '2' | '3')
    // eslint-disable-next-line react-hooks/exhaustive-deps -- reset when opened
  }, [form, editing?.id])

  const minor = parseAmount(price, currency) ?? 0
  const valid = name.trim() !== '' && minor > 0
  const priceUAH = convert(minor, currency, 'UAH', rates) ?? minor
  const willCool = !editing && threshold > 0 && priceUAH >= threshold

  const save = async () => {
    if (!valid) return
    const url =
      link.trim() && !/^https?:\/\//i.test(link.trim()) ? `https://${link.trim()}` : link.trim()
    const data = {
      name: name.trim(),
      price: minor,
      currency,
      link: url || undefined,
      note: note.trim() || undefined,
      priority: Number(priority) as 1 | 2 | 3,
    }
    if (editing) await db.wishlist.update(editing.id, data)
    else {
      await db.wishlist.add({
        ...data,
        status: 'wish',
        coolingUntil: coolingFor(priceUAH, threshold),
      } as Wish)
      toast(willCool ? t('wishlist.cooling') : t('common.saved'))
    }
    onClose()
  }

  return (
    <>
      <Sheet
        open={!!form}
        onClose={onClose}
        title={editing ? t('wishlist.edit') : t('wishlist.add')}
      >
        <div className="flex flex-col gap-4">
          <TextField
            label={t('wishlist.name')}
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={t('wishlist.namePlaceholder')}
            maxLength={60}
          />
          <div className="grid grid-cols-[1fr_auto] items-end gap-3">
            <TextField
              label={t('wishlist.price')}
              value={price}
              onChange={(e) => setPrice(e.target.value)}
              inputMode="decimal"
              placeholder="0"
            />
            <div className="flex gap-1.5 pb-1">
              {CURRENCIES.map((c) => (
                <Chip key={c} active={currency === c} onClick={() => setCurrency(c)}>
                  {c}
                </Chip>
              ))}
            </div>
          </div>
          <div>
            <Label>{t('wishlist.priorityLabel')}</Label>
            <Segmented<'1' | '2' | '3'>
              ariaLabel={t('wishlist.priorityLabel')}
              size="sm"
              value={priority}
              onChange={setPriority}
              options={[
                { value: '1', label: t('wishlist.priority.1') },
                { value: '2', label: t('wishlist.priority.2') },
                { value: '3', label: t('wishlist.priority.3') },
              ]}
            />
          </div>
          <TextField
            label={t('wishlist.link')}
            value={link}
            onChange={(e) => setLink(e.target.value)}
            inputMode="url"
            placeholder="rozetka.com.ua/…"
          />
          <TextField
            label={t('tx.note')}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder={t('wishlist.notePlaceholder')}
            maxLength={140}
          />
          {willCool && (
            <p className="flex items-start gap-2 rounded-2xl bg-accent/10 p-3 text-sm ring-1 ring-accent/25">
              <Hourglass size={18} className="mt-0.5 shrink-0 text-lavender" />
              {t('wishlist.willCool', {
                amount: formatMoney(threshold, 'UAH', {
                  lang: i18n.language,
                  compactZeroFraction: true,
                }),
              })}
            </p>
          )}
          <PrimaryButton disabled={!valid} onClick={() => void save()}>
            <Check size={18} />
            {t('common.save')}
          </PrimaryButton>
          {editing && (
            <PrimaryButton tone="danger" onClick={() => setConfirmDelete(true)}>
              <Trash2 size={18} />
              {t('common.delete')}
            </PrimaryButton>
          )}
        </div>
      </Sheet>
      <ConfirmSheet
        open={confirmDelete}
        title={t('wishlist.deleteTitle')}
        confirmLabel={t('common.delete')}
        danger
        onConfirm={async () => {
          if (editing) await db.wishlist.update(editing.id, { deletedAt: Date.now() })
          setConfirmDelete(false)
          onClose()
        }}
        onClose={() => setConfirmDelete(false)}
      />
    </>
  )
}
