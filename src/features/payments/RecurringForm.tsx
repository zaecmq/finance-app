import { useLiveQuery } from 'dexie-react-hooks'
import { Check, Minus, Plus, Trash2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useAccounts, useCategories } from '../../shared/data/hooks'
import { db } from '../../shared/db/db'
import { toDateInput } from '../../shared/lib/dates'
import { parseAmount, toMajor } from '../../shared/lib/money'
import { ConfirmSheet } from '../../shared/ui/Confirm'
import { Label, PrimaryButton, TextField } from '../../shared/ui/Field'
import { Segmented } from '../../shared/ui/Segmented'
import { Sheet } from '../../shared/ui/Sheet'
import { Switch } from '../../shared/ui/Switch'
import { toast } from '../../shared/ui/Toast'
import { nextOccurrence } from './calc'
import { AccountChips, CategoryChips } from './Pickers'
import { usePaymentSheets } from './store'
import { everyLabel } from './labels'
import type { Freq, Recurring } from './types'

const moneyStr = (minor: number, cur: string) => String(toMajor(minor, cur)).replace('.', ',')
const dayStart = (s: string) => new Date(`${s}T09:00`).getTime()

/** Create / edit a regular payment or subscription. */
export function RecurringForm() {
  const { t } = useTranslation()
  const form = usePaymentSheets((s) => s.recurringForm)
  const close = usePaymentSheets((s) => s.closeForms)
  const accounts = useAccounts().filter((a) => !a.archived)
  const categories = useCategories()
  const editing = useLiveQuery(() => (form?.id ? db.recurring.get(form.id) : undefined), [form?.id])

  const [name, setName] = useState('')
  const [type, setType] = useState<'expense' | 'income'>('expense')
  const [amount, setAmount] = useState('')
  const [accountId, setAccountId] = useState<string | null>(null)
  const [categoryId, setCategoryId] = useState<string | null>(null)
  const [freq, setFreq] = useState<Freq>('month')
  const [every, setEvery] = useState(1)
  const [day, setDay] = useState(() => toDateInput(Date.now()))
  const [end, setEnd] = useState('')
  const [auto, setAuto] = useState(false)
  const [active, setActive] = useState(true)
  const [confirmDelete, setConfirmDelete] = useState(false)

  useEffect(() => {
    if (!form) return
    if (form.id) {
      if (!editing) return
      setName(editing.name)
      setType(editing.type)
      setAmount(moneyStr(editing.amount, editing.currency))
      setAccountId(editing.accountId)
      setCategoryId(editing.categoryId ?? null)
      setFreq(editing.freq)
      setEvery(editing.every)
      setDay(toDateInput(nextOccurrence(editing) ?? editing.startDate))
      setEnd(editing.endDate ? toDateInput(editing.endDate) : '')
      setAuto(editing.auto)
      setActive(editing.active)
      return
    }
    setName('')
    setType('expense')
    setAmount('')
    setAccountId(accounts[0]?.id ?? null)
    setCategoryId(categories.find((c) => c.builtinKey === 'subscriptions')?.id ?? null)
    setFreq('month')
    setEvery(1)
    setDay(toDateInput(Date.now()))
    setEnd('')
    setAuto(false)
    setActive(true)
    setConfirmDelete(false)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- reset when opened / record loads
  }, [form, editing?.id])

  const account = accounts.find((a) => a.id === accountId)
  const currency = account?.currency ?? 'UAH'
  const minor = parseAmount(amount, currency) ?? 0
  const valid = name.trim() !== '' && minor > 0 && !!account && !!day

  const save = async () => {
    if (!valid || !account) return
    const cat = categories.find((c) => c.id === categoryId)
    const start = dayStart(day)
    const keepSeries =
      editing &&
      editing.freq === freq &&
      editing.every === every &&
      toDateInput(nextOccurrence(editing) ?? editing.startDate) === day
    const data = {
      name: name.trim(),
      type,
      amount: minor,
      currency,
      accountId: account.id,
      categoryId,
      tagIds: editing?.tagIds ?? [],
      freq,
      every,
      startDate: keepSeries ? editing.startDate : start,
      done: keepSeries ? editing.done : 0,
      endDate: end ? dayStart(end) : null,
      auto,
      active,
      icon: cat?.icon ?? 'repeat',
      color: cat?.color ?? '#8B5CF6',
    }
    if (editing) await db.recurring.update(editing.id, data)
    else await db.recurring.add(data as Recurring)
    toast(t('common.saved'))
    close()
  }

  const remove = async () => {
    if (!editing) return
    await db.recurring.update(editing.id, { deletedAt: Date.now() })
    setConfirmDelete(false)
    toast(t('recurring.deleted'))
    close()
  }

  return (
    <>
      <Sheet
        open={!!form}
        onClose={close}
        title={editing ? t('recurring.edit') : t('recurring.new')}
      >
        <div className="flex flex-col gap-4">
          <Segmented<'expense' | 'income'>
            ariaLabel={t('tx.type')}
            size="sm"
            value={type}
            onChange={(v) => {
              setType(v)
              setCategoryId(null)
            }}
            options={[
              { value: 'expense', label: t('recurring.payment') },
              { value: 'income', label: t('actions.income') },
            ]}
          />
          <TextField
            label={t('recurring.name')}
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={type === 'expense' ? 'Netflix, оренда, інтернет…' : 'Зарплата, аванс…'}
            maxLength={60}
          />
          <TextField
            label={`${t('recurring.amount')}, ${currency}`}
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            inputMode="decimal"
            placeholder="0"
          />
          <AccountChips value={accountId} onChange={setAccountId} label={t('tx.account')} />
          <CategoryChips
            kind={type}
            value={categoryId}
            onChange={setCategoryId}
            label={t('tx.category')}
          />

          <div>
            <Label>{t('recurring.repeat')}</Label>
            <div className="flex items-center gap-2">
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  aria-label="-1"
                  disabled={every <= 1}
                  onClick={() => setEvery((v) => Math.max(1, v - 1))}
                  className="grid size-10 place-items-center rounded-full bg-surface-2 ring-1 ring-line disabled:opacity-30"
                >
                  <Minus size={16} />
                </button>
                <span className="tabular w-7 text-center font-semibold">{every}</span>
                <button
                  type="button"
                  aria-label="+1"
                  onClick={() => setEvery((v) => Math.min(99, v + 1))}
                  className="grid size-10 place-items-center rounded-full bg-surface-2 ring-1 ring-line"
                >
                  <Plus size={16} />
                </button>
              </div>
              <div className="flex-1">
                <Segmented<Freq>
                  ariaLabel={t('recurring.repeat')}
                  size="sm"
                  value={freq}
                  onChange={setFreq}
                  options={[
                    { value: 'day', label: t('recurring.freq.day') },
                    { value: 'week', label: t('recurring.freq.week') },
                    { value: 'month', label: t('recurring.freq.month') },
                    { value: 'year', label: t('recurring.freq.year') },
                  ]}
                />
              </div>
            </div>
            <p className="mt-1.5 px-1 text-sm text-muted">{everyLabel(t, freq, every)}</p>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <TextField
              label={t('recurring.next')}
              type="date"
              value={day}
              onChange={(e) => setDay(e.target.value)}
            />
            <TextField
              label={t('recurring.until')}
              type="date"
              value={end}
              onChange={(e) => setEnd(e.target.value)}
            />
          </div>

          <div className="flex items-center gap-3 rounded-2xl bg-surface-2/50 p-3 ring-1 ring-line">
            <div className="min-w-0 flex-1">
              <p className="font-medium">{t('recurring.auto')}</p>
              <p className="text-sm text-muted">
                {auto ? t('recurring.autoOn') : t('recurring.autoOff')}
              </p>
            </div>
            <Switch checked={auto} onChange={setAuto} label={t('recurring.auto')} />
          </div>

          {editing && (
            <div className="flex items-center gap-3 rounded-2xl bg-surface-2/50 p-3 ring-1 ring-line">
              <p className="min-w-0 flex-1 font-medium">{t('recurring.active')}</p>
              <Switch checked={active} onChange={setActive} label={t('recurring.active')} />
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
        title={t('recurring.deleteTitle')}
        confirmLabel={t('common.delete')}
        danger
        onConfirm={() => void remove()}
        onClose={() => setConfirmDelete(false)}
      />
    </>
  )
}
