import { format } from 'date-fns'
import { useLiveQuery } from 'dexie-react-hooks'
import { Check, Minus, Plus, ShieldCheck, Target, Trash2 } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useAccounts, useBalances, useTransactions } from '../../shared/data/hooks'
import { db } from '../../shared/db/db'
import { dfLocale, toDateInput } from '../../shared/lib/dates'
import { formatMoney, parseAmount, toMajor } from '../../shared/lib/money'
import { convert } from '../../shared/lib/rates'
import { usePrefs } from '../../shared/prefs/store'
import { ConfirmSheet } from '../../shared/ui/Confirm'
import { Chip, IconBadge, Label, PrimaryButton, TextField } from '../../shared/ui/Field'
import { SectionTitle } from '../../shared/ui/GlassCard'
import { Segmented } from '../../shared/ui/Segmented'
import { Sheet } from '../../shared/ui/Sheet'
import { toast } from '../../shared/ui/Toast'
import { useRates } from '../rates/useRates'
import { valueIn, type HoldingWithState } from '../savings/hooks'
import { avgMonthlySpending, goalProgress } from './calc'
import type { Goal, GoalKind } from './types'
import { Money, maskText } from '../../shared/ui/Money'

const CURRENCIES = ['UAH', 'USD', 'EUR']
const ICONS = ['target', 'plane', 'car', 'house', 'laptop', 'smartphone', 'gift', 'graduation-cap']
const COLORS = ['#8B5CF6', '#06B6D4', '#22C55E', '#F59E0B', '#EC4899', '#3B82F6']
/** months × average spending, rounded up to whole hundreds (76 637,22 → 76 700) */
const fundTarget = (perMonth: number, months: number) =>
  Math.ceil((perMonth * months) / 10_000) * 10_000
const moneyStr = (minor: number, cur: string) => String(toMajor(minor, cur)).replace('.', ',')

function useGoals(): Goal[] {
  return (
    useLiveQuery(async () =>
      (await db.goals.toArray()).filter((g) => !g.deletedAt).sort((a, b) => a.order - b.order),
    ) ?? []
  )
}

/** What's saved for a goal now: linked accounts + linked savings + money kept elsewhere. */
function useSavedFor(items: HoldingWithState[]) {
  const accounts = useAccounts()
  const balances = useBalances(accounts, useTransactions())
  const { rates } = useRates()
  return (g: Goal) => {
    let sum = g.manual
    for (const id of g.accountIds) {
      const a = accounts.find((x) => x.id === id)
      if (!a || a.deletedAt) continue
      sum += convert(balances.get(a.id) ?? 0, a.currency, g.currency, rates) ?? 0
    }
    for (const id of g.holdingIds) {
      const x = items.find((i) => i.holding.id === id)
      if (!x || x.holding.deletedAt) continue
      sum += valueIn(x.state.value, x.holding.currency, g.currency, rates) ?? 0
    }
    return Math.round(sum)
  }
}

/** Average monthly spending in the goal currency (for the emergency fund). */
function useMonthlySpend() {
  const txs = useTransactions()
  const { rates } = useRates()
  const [now] = useState(() => Date.now())
  const uah = useMemo(() => avgMonthlySpending(txs, rates, now), [txs, rates, now])
  return (currency: string) => convert(uah, 'UAH', currency, rates) ?? 0
}

/** Savings page block: goals and the emergency fund. */
export function GoalsSection({ items }: { items: HoldingWithState[] }) {
  const { t, i18n } = useTranslation()
  const lang = i18n.language
  const hide = usePrefs((s) => s.hideAmounts)
  const goals = useGoals()
  const savedFor = useSavedFor(items)
  const monthly = useMonthlySpend()
  const [form, setForm] = useState<{ id: string | null; kind: GoalKind } | null>(null)
  const fmt = (v: number, cur: string) => formatMoney(v, cur, { lang, compactZeroFraction: true })
  const m = (...a: Parameters<typeof fmt>) => <Money>{fmt(...a)}</Money>
  const ms = (...a: Parameters<typeof fmt>) => maskText(hide, fmt(...a))
  const hasFund = goals.some((g) => g.kind === 'emergency')

  return (
    <section className="min-w-0 lg:col-span-2">
      <SectionTitle>{t('goals.title')}</SectionTitle>
      <div className="grid gap-2 lg:grid-cols-2 [&>*]:min-w-0">
        {goals.map((g) => {
          const perMonthSpend = monthly(g.currency)
          const target =
            g.kind === 'emergency' ? fundTarget(perMonthSpend, g.months ?? 3) : g.target
          const saved = savedFor(g)
          const p = goalProgress(saved, target, g.deadline)
          const lasts = perMonthSpend > 0 ? saved / perMonthSpend : null
          return (
            <button
              key={g.id}
              type="button"
              onClick={() => setForm({ id: g.id, kind: g.kind })}
              className="glass flex w-full min-w-0 flex-col gap-2.5 rounded-3xl p-3.5 text-left"
            >
              <span className="flex items-center gap-3">
                <IconBadge icon={g.icon} color={g.color} size={42} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold">{g.name}</span>
                  <span className="line-clamp-2 block text-sm text-muted">
                    {g.kind === 'emergency'
                      ? lasts !== null
                        ? t('goals.lasts', {
                            months: lasts.toLocaleString(lang, { maximumFractionDigits: 1 }),
                            target: g.months ?? 3,
                          })
                        : t('goals.noSpending')
                      : p.done
                        ? t('goals.reached')
                        : g.deadline && p.perMonth !== undefined
                          ? t('goals.perMonth', {
                              amount: ms(p.perMonth, g.currency),
                              date: format(g.deadline, 'd MMM yyyy', { locale: dfLocale(lang) }),
                            })
                          : t('goals.left', { amount: ms(p.left, g.currency) })}
                  </span>
                </span>
                <span className="tabular shrink-0 text-right text-sm font-bold">
                  {Math.round(p.pct * 100)}%
                </span>
              </span>
              <span className="h-2 overflow-hidden rounded-full bg-surface-2">
                <span
                  className="block h-full rounded-full transition-[width] duration-500"
                  style={{
                    width: `${Math.max(2, p.pct * 100)}%`,
                    background: p.done ? 'var(--income)' : g.color,
                  }}
                />
              </span>
              <span className="tabular flex justify-between text-sm text-muted">
                <span>{m(saved, g.currency)}</span>
                <span>{target > 0 ? m(target, g.currency) : '—'}</span>
              </span>
            </button>
          )
        })}
        <div
          className={`grid gap-2 ${hasFund ? '' : 'grid-cols-2'} ${goals.length % 2 === 0 ? 'lg:col-span-2' : ''}`}
        >
          <button
            type="button"
            onClick={() => setForm({ id: null, kind: 'goal' })}
            className="flex min-h-12 items-center justify-center gap-2 rounded-2xl border border-dashed border-line text-sm font-medium text-lavender hover:bg-surface-2/40"
          >
            <Target size={18} />
            {t('goals.newGoal')}
          </button>
          {!hasFund && (
            <button
              type="button"
              onClick={() => setForm({ id: null, kind: 'emergency' })}
              className="flex min-h-12 items-center justify-center gap-2 rounded-2xl border border-dashed border-line text-sm font-medium text-lavender hover:bg-surface-2/40"
            >
              <ShieldCheck size={18} />
              {t('goals.newFund')}
            </button>
          )}
        </div>
      </div>
      <GoalForm form={form} onClose={() => setForm(null)} items={items} monthly={monthly} />
    </section>
  )
}

function GoalForm({
  form,
  onClose,
  items,
  monthly,
}: {
  form: { id: string | null; kind: GoalKind } | null
  onClose: () => void
  items: HoldingWithState[]
  monthly: (currency: string) => number
}) {
  const hideForm = usePrefs((s) => s.hideAmounts)
  const { t, i18n } = useTranslation()
  const lang = i18n.language
  const accounts = useAccounts().filter((a) => !a.archived)
  const goals = useGoals()
  const editing = goals.find((g) => g.id === form?.id)
  const [kind, setKind] = useState<GoalKind>('goal')
  const [name, setName] = useState('')
  const [target, setTarget] = useState('')
  const [currency, setCurrency] = useState('UAH')
  const [months, setMonths] = useState(3)
  const [deadline, setDeadline] = useState('')
  const [accountIds, setAccountIds] = useState<string[]>([])
  const [holdingIds, setHoldingIds] = useState<string[]>([])
  const [manual, setManual] = useState('')
  const [icon, setIcon] = useState('target')
  const [color, setColor] = useState(COLORS[0]!)
  const [confirmDelete, setConfirmDelete] = useState(false)

  useEffect(() => {
    if (!form) return
    setConfirmDelete(false)
    if (editing) {
      setKind(editing.kind)
      setName(editing.name)
      setTarget(editing.target ? moneyStr(editing.target, editing.currency) : '')
      setCurrency(editing.currency)
      setMonths(editing.months ?? 3)
      setDeadline(editing.deadline ? toDateInput(editing.deadline) : '')
      setAccountIds(editing.accountIds)
      setHoldingIds(editing.holdingIds)
      setManual(editing.manual ? moneyStr(editing.manual, editing.currency) : '')
      setIcon(editing.icon)
      setColor(editing.color)
      return
    }
    setKind(form.kind)
    setName(form.kind === 'emergency' ? t('goals.fundName') : '')
    setTarget('')
    setCurrency('UAH')
    setMonths(3)
    setDeadline('')
    // the emergency fund usually lives in a jar / deposit: suggest jars
    setAccountIds(
      form.kind === 'emergency'
        ? accounts.filter((a) => a.type === 'bank_jar').map((a) => a.id)
        : [],
    )
    setHoldingIds([])
    setManual('')
    setIcon(form.kind === 'emergency' ? 'shield' : 'target')
    setColor(form.kind === 'emergency' ? '#22C55E' : COLORS[0]!)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- reset when opened
  }, [form, editing?.id])

  const targetMinor = parseAmount(target, currency) ?? 0
  const manualMinor = parseAmount(manual || '0', currency) ?? 0
  const spend = monthly(currency)
  const valid = name.trim() !== '' && (kind === 'emergency' || targetMinor > 0)
  const toggle = (list: string[], id: string) =>
    list.includes(id) ? list.filter((x) => x !== id) : [...list, id]

  const save = async () => {
    if (!valid) return
    const data = {
      kind,
      name: name.trim(),
      target: kind === 'goal' ? targetMinor : 0,
      currency,
      months: kind === 'emergency' ? months : undefined,
      deadline: kind === 'goal' && deadline ? new Date(`${deadline}T12:00`).getTime() : null,
      accountIds,
      holdingIds,
      manual: manualMinor,
      icon,
      color,
    }
    if (editing) await db.goals.update(editing.id, data)
    else
      await db.goals.add({
        ...data,
        order: goals.reduce((mx, g) => Math.max(mx, g.order), 0) + 1,
      } as Goal)
    toast(t('common.saved'))
    onClose()
  }

  return (
    <>
      <Sheet
        open={!!form}
        onClose={onClose}
        title={
          kind === 'emergency'
            ? t('goals.fundName')
            : editing
              ? t('goals.goal')
              : t('goals.newGoal')
        }
      >
        <div className="flex flex-col gap-4">
          {!editing && (
            <Segmented<GoalKind>
              ariaLabel={t('goals.title')}
              size="sm"
              value={kind}
              onChange={(k) => {
                setKind(k)
                if (k === 'emergency') {
                  setName(t('goals.fundName'))
                  setIcon('shield')
                  setColor('#22C55E')
                } else if (name === t('goals.fundName')) setName('')
              }}
              options={[
                { value: 'goal', label: t('goals.goal') },
                { value: 'emergency', label: t('goals.fundName') },
              ]}
            />
          )}
          {kind === 'emergency' && <p className="px-1 text-sm text-muted">{t('goals.fundHint')}</p>}
          <TextField
            label={t('goals.name')}
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={t('goals.namePlaceholder')}
            maxLength={40}
          />
          {kind === 'goal' ? (
            <div className="grid grid-cols-[1fr_auto] items-end gap-3">
              <TextField
                label={t('goals.target')}
                value={target}
                onChange={(e) => setTarget(e.target.value)}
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
          ) : (
            <div>
              <Label>{t('goals.months')}</Label>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  aria-label="-1"
                  disabled={months <= 1}
                  onClick={() => setMonths((v) => Math.max(1, v - 1))}
                  className="grid size-11 place-items-center rounded-full bg-surface-2 ring-1 ring-line disabled:opacity-30"
                >
                  <Minus size={16} />
                </button>
                <span className="tabular w-8 text-center text-2xl font-bold">{months}</span>
                <button
                  type="button"
                  aria-label="+1"
                  onClick={() => setMonths((v) => Math.min(24, v + 1))}
                  className="grid size-11 place-items-center rounded-full bg-surface-2 ring-1 ring-line"
                >
                  <Plus size={16} />
                </button>
                <span className="min-w-0 flex-1 text-sm text-muted">
                  {spend > 0
                    ? t('goals.fundTarget', {
                        avg: maskText(
                          hideForm,
                          formatMoney(spend, currency, { lang, compactZeroFraction: true }),
                        ),
                        total: maskText(
                          hideForm,
                          formatMoney(fundTarget(spend, months), currency, {
                            lang,
                            compactZeroFraction: true,
                          }),
                        ),
                      })
                    : t('goals.noSpending')}
                </span>
              </div>
            </div>
          )}
          {kind === 'goal' && (
            <TextField
              label={t('goals.deadline')}
              type="date"
              value={deadline}
              onChange={(e) => setDeadline(e.target.value)}
            />
          )}

          <div>
            <Label>{t('goals.accounts')}</Label>
            <div className="flex flex-wrap gap-2">
              {accounts.map((a) => (
                <Chip
                  key={a.id}
                  active={accountIds.includes(a.id)}
                  onClick={() => setAccountIds((l) => toggle(l, a.id))}
                >
                  {a.name}
                </Chip>
              ))}
            </div>
          </div>
          {items.some((x) => !x.holding.archived) && (
            <div>
              <Label>{t('goals.holdings')}</Label>
              <div className="flex flex-wrap gap-2">
                {items
                  .filter((x) => !x.holding.archived)
                  .map(({ holding: h }) => (
                    <Chip
                      key={h.id}
                      active={holdingIds.includes(h.id)}
                      onClick={() => setHoldingIds((l) => toggle(l, h.id))}
                    >
                      {h.name}
                    </Chip>
                  ))}
              </div>
            </div>
          )}
          <TextField
            label={`${t('goals.manual')}, ${currency}`}
            value={manual}
            onChange={(e) => setManual(e.target.value)}
            inputMode="decimal"
            placeholder="0"
          />
          <p className="-mt-2 px-1 text-sm text-muted">{t('goals.sourcesHint')}</p>

          {kind === 'goal' && (
            <div>
              <Label>{t('common.icon')}</Label>
              <div className="flex flex-wrap gap-2">
                {ICONS.map((i) => (
                  <button
                    key={i}
                    type="button"
                    aria-label={i}
                    onClick={() => setIcon(i)}
                    className={`rounded-2xl p-1 ${icon === i ? 'ring-2 ring-accent' : ''}`}
                  >
                    <IconBadge icon={i} color={color} size={40} />
                  </button>
                ))}
              </div>
              <div className="mt-2 flex gap-2">
                {COLORS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    aria-label={c}
                    onClick={() => setColor(c)}
                    className={`size-9 rounded-full ${color === c ? 'ring-2 ring-text ring-offset-2 ring-offset-surface' : ''}`}
                    style={{ background: c }}
                  />
                ))}
              </div>
            </div>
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
        title={t('goals.deleteTitle')}
        confirmLabel={t('common.delete')}
        danger
        onConfirm={async () => {
          if (editing) await db.goals.update(editing.id, { deletedAt: Date.now() })
          setConfirmDelete(false)
          onClose()
        }}
        onClose={() => setConfirmDelete(false)}
      />
    </>
  )
}
