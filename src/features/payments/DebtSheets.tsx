import { useLiveQuery } from 'dexie-react-hooks'
import { format } from 'date-fns'
import { Check, PencilLine, Plus, Trash2, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useAccounts } from '../../shared/data/hooks'
import { db } from '../../shared/db/db'
import { composeDate, dfLocale, toDateInput } from '../../shared/lib/dates'
import { formatMoney, parseAmount, toMajor } from '../../shared/lib/money'
import { ConfirmSheet } from '../../shared/ui/Confirm'
import { Chip, Label, PrimaryButton, TextField } from '../../shared/ui/Field'
import { Segmented } from '../../shared/ui/Segmented'
import { Sheet } from '../../shared/ui/Sheet'
import { toast } from '../../shared/ui/Toast'
import { newId } from '../../shared/lib/id'
import { useRates } from '../rates/useRates'
import { addDebtPayment, deleteDebt, removeDebtPayment, saveDebt } from './actions'
import { debtLeft, debtPaid } from './calc'
import { AccountChips } from './Pickers'
import { usePaymentSheets } from './store'
import type { Debt, DebtDirection } from './types'

const CURRENCIES = ['UAH', 'USD', 'EUR', 'USDT']
const moneyStr = (minor: number, cur: string) => String(toMajor(minor, cur)).replace('.', ',')
const dateOf = (s: string) => new Date(`${s}T12:00`).getTime()

/** Create / edit a personal debt. */
export function DebtForm() {
  const { t } = useTranslation()
  const form = usePaymentSheets((s) => s.debtForm)
  const close = usePaymentSheets((s) => s.closeForms)
  const openDebt = usePaymentSheets((s) => s.openDebt)
  const accounts = useAccounts()
  const { rates } = useRates()
  const editing = useLiveQuery(() => (form?.id ? db.debts.get(form.id) : undefined), [form?.id])

  const [direction, setDirection] = useState<DebtDirection>('i_owe')
  const [person, setPerson] = useState('')
  const [amount, setAmount] = useState('')
  const [accountId, setAccountId] = useState<string | null>(null)
  const [currency, setCurrency] = useState('UAH')
  const [day, setDay] = useState(() => toDateInput(Date.now()))
  const [due, setDue] = useState('')
  const [note, setNote] = useState('')

  useEffect(() => {
    if (!form) return
    if (form.id) {
      if (!editing) return
      setDirection(editing.direction)
      setPerson(editing.person)
      setAmount(moneyStr(editing.amount, editing.currency))
      setAccountId(editing.accountId ?? null)
      setCurrency(editing.currency)
      setDay(toDateInput(editing.date))
      setDue(editing.dueDate ? toDateInput(editing.dueDate) : '')
      setNote(editing.note)
      return
    }
    setDirection(form.direction)
    setPerson('')
    setAmount('')
    setAccountId(null)
    setCurrency('UAH')
    setDay(toDateInput(Date.now()))
    setDue('')
    setNote('')
    // eslint-disable-next-line react-hooks/exhaustive-deps -- reset when opened / record loads
  }, [form, editing?.id])

  const account = accounts.find((a) => a.id === accountId)
  const cur = account?.currency ?? currency
  const minor = parseAmount(amount, cur) ?? 0
  // with payments the currency can't change any more
  const locked = !!editing && editing.payments.length > 0
  const valid = person.trim() !== '' && minor > 0 && !!day

  const save = async () => {
    if (!valid) return
    const d: Debt = {
      ...(editing ?? ({ id: newId(), payments: [] } as unknown as Debt)),
      direction,
      person: person.trim(),
      amount: minor,
      currency: cur,
      date: composeDate(day, editing?.date),
      dueDate: due ? dateOf(due) : null,
      note: note.trim(),
    }
    if (editing) d.closedAt = debtPaid(d) >= d.amount ? (editing.closedAt ?? Date.now()) : null
    const label = `${person.trim()}${note.trim() ? ` · ${note.trim()}` : ''}`
    await saveDebt(db, d, { withAccount: accountId, note: label }, rates)
    toast(t('common.saved'))
    close()
    openDebt(d.id)
  }

  return (
    <Sheet open={!!form} onClose={close} title={editing ? t('debts.edit') : t('debts.new')}>
      <div className="flex flex-col gap-4">
        <Segmented<DebtDirection>
          ariaLabel={t('debts.title')}
          size="sm"
          value={direction}
          onChange={setDirection}
          options={[
            { value: 'i_owe', label: t('debts.iOwe') },
            { value: 'owed_to_me', label: t('debts.owedToMe') },
          ]}
        />
        <TextField
          label={direction === 'i_owe' ? t('debts.whom') : t('debts.who')}
          value={person}
          onChange={(e) => setPerson(e.target.value)}
          placeholder={t('debts.personPlaceholder')}
          maxLength={40}
        />
        <TextField
          label={`${t('debts.amount')}, ${cur}`}
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          inputMode="decimal"
          placeholder="0"
        />
        <AccountChips
          value={accountId}
          onChange={(id) => !locked && setAccountId(id)}
          label={direction === 'i_owe' ? t('debts.accountIn') : t('debts.accountOut')}
          noneLabel={t('debts.noAccount')}
        />
        {!accountId && (
          <div className="flex gap-2">
            {CURRENCIES.map((c) => (
              <Chip key={c} active={currency === c} onClick={() => !locked && setCurrency(c)}>
                {c}
              </Chip>
            ))}
          </div>
        )}
        <p className="-mt-2 px-1 text-sm text-muted">
          {accountId ? t('debts.accountHint') : t('debts.noAccountHint')}
        </p>
        <div className="grid grid-cols-2 gap-3">
          <TextField
            label={t('debts.date')}
            type="date"
            value={day}
            onChange={(e) => setDay(e.target.value)}
          />
          <TextField
            label={t('debts.due')}
            type="date"
            value={due}
            onChange={(e) => setDue(e.target.value)}
          />
        </div>
        <TextField
          label={t('tx.note')}
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder={t('debts.notePlaceholder')}
          maxLength={100}
        />
        <PrimaryButton disabled={!valid} onClick={() => void save()}>
          <Check size={18} />
          {t('common.save')}
        </PrimaryButton>
      </div>
    </Sheet>
  )
}

/** Details of a debt: what is left, returns, add a return. */
export function DebtDetails() {
  const { t, i18n } = useTranslation()
  const lang = i18n.language
  const id = usePaymentSheets((s) => s.debtId)
  const openDebt = usePaymentSheets((s) => s.openDebt)
  const editDebt = usePaymentSheets((s) => s.editDebt)
  const accounts = useAccounts()
  const { rates } = useRates()
  const d = useLiveQuery(() => (id ? db.debts.get(id) : undefined), [id])
  const [adding, setAdding] = useState(false)
  const [amount, setAmount] = useState('')
  const [day, setDay] = useState(() => toDateInput(Date.now()))
  const [accountId, setAccountId] = useState<string | null>(null)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [now] = useState(() => Date.now())

  useEffect(() => {
    setAdding(false)
    setConfirmDelete(false)
  }, [id])

  if (!d) return null
  const left = debtLeft(d)
  const paid = debtPaid(d)
  const m = (v: number) => formatMoney(v, d.currency, { lang })
  const dayFmt = (ms: number) => format(ms, 'd MMM yyyy', { locale: dfLocale(lang) })
  const minor = parseAmount(amount, d.currency) ?? 0
  const sameCurrency = accounts.filter((a) => !a.archived && a.currency === d.currency)

  const startAdding = () => {
    setAmount(moneyStr(left, d.currency))
    setDay(toDateInput(Date.now()))
    setAccountId(d.accountId && sameCurrency.some((a) => a.id === d.accountId) ? d.accountId : null)
    setAdding(true)
  }

  const addPayment = async () => {
    if (minor <= 0) return
    await addDebtPayment(
      db,
      d,
      { amount: minor, date: composeDate(day), accountId, note: d.person },
      rates,
    )
    setAdding(false)
    toast(minor >= left ? t('debts.closedToast') : t('common.saved'))
  }

  return (
    <>
      <Sheet open={!!id} onClose={() => openDebt(null)} title={d.person}>
        <div className="flex flex-col gap-4">
          <div className="text-center">
            <p className="text-sm text-muted">
              {d.direction === 'i_owe' ? t('debts.iOweLeft') : t('debts.owedLeft')}
            </p>
            <p
              className={`tabular text-4xl font-bold tracking-tight ${d.closedAt ? 'text-muted' : d.direction === 'i_owe' ? 'text-expense' : 'text-income'}`}
            >
              {d.closedAt ? t('debts.closed') : m(left)}
            </p>
            <p className="mt-1 text-sm text-muted">
              {t('debts.ofTotal', { paid: m(paid), total: m(d.amount) })}
            </p>
            <div className="mx-auto mt-3 h-2 max-w-xs overflow-hidden rounded-full bg-surface-2">
              <div
                className="h-full rounded-full bg-accent"
                style={{ width: `${Math.min(100, (paid / d.amount) * 100)}%` }}
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2 text-sm">
            <div className="rounded-2xl bg-surface-2/50 p-3 ring-1 ring-line">
              <p className="text-muted">{t('debts.date')}</p>
              <p className="font-medium">{dayFmt(d.date)}</p>
            </div>
            <div className="rounded-2xl bg-surface-2/50 p-3 ring-1 ring-line">
              <p className="text-muted">{t('debts.due')}</p>
              <p
                className={`font-medium ${!d.closedAt && d.dueDate && d.dueDate < now ? 'text-expense' : ''}`}
              >
                {d.dueDate ? dayFmt(d.dueDate) : '—'}
              </p>
            </div>
          </div>
          {d.note && <p className="px-1 text-sm text-muted">{d.note}</p>}

          {d.payments.length > 0 && (
            <div>
              <Label>{t('debts.returns')}</Label>
              <div className="flex flex-col gap-1">
                {d.payments.map((p) => (
                  <div
                    key={p.id}
                    className="flex min-h-11 items-center gap-3 rounded-2xl bg-surface-2/40 px-3"
                  >
                    <span className="flex-1 text-sm">{dayFmt(p.date)}</span>
                    <span className="tabular font-semibold">{m(p.amount)}</span>
                    <button
                      type="button"
                      aria-label={t('common.delete')}
                      onClick={() => void removeDebtPayment(db, d, p.id)}
                      className="grid size-9 place-items-center rounded-full text-muted hover:bg-surface-2 hover:text-expense"
                    >
                      <X size={16} />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {adding ? (
            <div className="flex flex-col gap-3 rounded-3xl bg-surface-2/40 p-3 ring-1 ring-line">
              <div className="grid grid-cols-2 gap-3">
                <TextField
                  label={`${t('debts.returnAmount')}, ${d.currency}`}
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  inputMode="decimal"
                />
                <TextField
                  label={t('debts.date')}
                  type="date"
                  value={day}
                  onChange={(e) => setDay(e.target.value)}
                />
              </div>
              <AccountChips
                value={accountId}
                onChange={setAccountId}
                currency={d.currency}
                label={d.direction === 'i_owe' ? t('debts.payFrom') : t('debts.payTo')}
                noneLabel={t('debts.noAccount')}
              />
              <PrimaryButton disabled={minor <= 0} onClick={() => void addPayment()}>
                <Check size={18} />
                {t('common.save')}
              </PrimaryButton>
            </div>
          ) : (
            !d.closedAt && (
              <PrimaryButton onClick={startAdding}>
                <Plus size={18} />
                {d.direction === 'i_owe' ? t('debts.iReturned') : t('debts.theyReturned')}
              </PrimaryButton>
            )
          )}
          <div className="grid grid-cols-2 gap-2">
            <PrimaryButton tone="ghost" onClick={() => editDebt(d.id)}>
              <PencilLine size={18} />
              {t('common.edit')}
            </PrimaryButton>
            <PrimaryButton tone="danger" onClick={() => setConfirmDelete(true)}>
              <Trash2 size={18} />
              {t('common.delete')}
            </PrimaryButton>
          </div>
        </div>
      </Sheet>
      <ConfirmSheet
        open={confirmDelete}
        title={t('debts.deleteTitle')}
        confirmLabel={t('common.delete')}
        danger
        onConfirm={async () => {
          await deleteDebt(db, d)
          setConfirmDelete(false)
          openDebt(null)
          toast(t('debts.deleted'))
        }}
        onClose={() => setConfirmDelete(false)}
      >
        <p className="text-sm text-muted">{t('debts.deleteText')}</p>
      </ConfirmSheet>
    </>
  )
}
