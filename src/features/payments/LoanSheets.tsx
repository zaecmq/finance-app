import { addMonths, format } from 'date-fns'
import { useLiveQuery } from 'dexie-react-hooks'
import { Check, CircleCheck, PencilLine, Trash2 } from 'lucide-react'
import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { useCategories } from '../../shared/data/hooks'
import { db } from '../../shared/db/db'
import { dfLocale, toDateInput } from '../../shared/lib/dates'
import { formatMoney, parseAmount, toMajor } from '../../shared/lib/money'
import { ConfirmSheet } from '../../shared/ui/Confirm'
import { Chip, Label, PrimaryButton, TextField } from '../../shared/ui/Field'
import { Segmented } from '../../shared/ui/Segmented'
import { Sheet } from '../../shared/ui/Sheet'
import { Switch } from '../../shared/ui/Switch'
import { toast } from '../../shared/ui/Toast'
import { useRates } from '../rates/useRates'
import { deleteLoan, pastPaymentsAsPaid, payLoan, unpayLoan } from './actions'
import { loanState } from './calc'
import { AccountChips, CategoryChips } from './Pickers'
import { usePaymentSheets } from './store'
import type { Loan, LoanKind, LoanMethod } from './types'

const CURRENCIES = ['UAH', 'USD', 'EUR']
const LENDERS = ['monobank', 'ПриватБанк', 'Rozetka', 'Comfy']
const moneyStr = (minor: number, cur: string) => String(toMajor(minor, cur)).replace('.', ',')
const numIn = (s: string) => Number(s.replace(/\s/g, '').replace(',', '.'))
const pctStr = (v: number) => (v ? String(v).replace('.', ',') : '')
const dateOf = (s: string) => new Date(`${s}T10:00`).getTime()

/** Create / edit a credit or an installment ("Покупка частинами"). */
export function LoanForm() {
  const { t, i18n } = useTranslation()
  const lang = i18n.language
  const form = usePaymentSheets((s) => s.loanForm)
  const close = usePaymentSheets((s) => s.closeForms)
  const openLoan = usePaymentSheets((s) => s.openLoan)
  const categories = useCategories()
  const editing = useLiveQuery(() => (form?.id ? db.loans.get(form.id) : undefined), [form?.id])

  const [kind, setKind] = useState<LoanKind>('credit')
  const [name, setName] = useState('')
  const [lender, setLender] = useState('')
  const [currency, setCurrency] = useState('UAH')
  const [principal, setPrincipal] = useState('')
  const [count, setCount] = useState('')
  const [rate, setRate] = useState('')
  const [method, setMethod] = useState<LoanMethod>('annuity')
  const [fixed, setFixed] = useState('')
  const [feePct, setFeePct] = useState('')
  const [oneTime, setOneTime] = useState('')
  const [start, setStart] = useState(() => toDateInput(Date.now()))
  const [first, setFirst] = useState(() => toDateInput(addMonths(Date.now(), 1).getTime()))
  const [accountId, setAccountId] = useState<string | null>(null)
  const [categoryId, setCategoryId] = useState<string | null>(null)
  const [pastPaid, setPastPaid] = useState(true)
  const [today] = useState(() => new Date().setHours(0, 0, 0, 0))

  useEffect(() => {
    if (!form) return
    if (form.id) {
      if (!editing) return
      setKind(editing.kind)
      setName(editing.name)
      setLender(editing.lender)
      setCurrency(editing.currency)
      setPrincipal(moneyStr(editing.principal, editing.currency))
      setCount(String(editing.count))
      setRate(pctStr(editing.rate))
      setMethod(editing.method)
      setFixed(editing.fixedPayment ? moneyStr(editing.fixedPayment, editing.currency) : '')
      setFeePct(pctStr(editing.monthlyFeePct))
      setOneTime(editing.oneTimeFee ? moneyStr(editing.oneTimeFee, editing.currency) : '')
      setStart(toDateInput(editing.startDate))
      setFirst(toDateInput(editing.firstPayment))
      setAccountId(editing.accountId ?? null)
      setCategoryId(editing.categoryId ?? null)
      return
    }
    setKind(form.kind)
    setName('')
    setLender('')
    setCurrency('UAH')
    setPrincipal('')
    setCount(form.kind === 'installment' ? '4' : '12')
    setRate('')
    setMethod(form.kind === 'installment' ? 'equal' : 'annuity')
    setFixed('')
    setFeePct('')
    setOneTime('')
    setStart(toDateInput(Date.now()))
    setFirst(toDateInput(addMonths(Date.now(), 1).getTime()))
    setAccountId(null)
    setCategoryId(categories.find((c) => c.builtinKey === 'loans')?.id ?? null)
    setPastPaid(true)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- reset when opened / record loads
  }, [form, editing?.id])

  const principalMinor = parseAmount(principal, currency) ?? 0
  const n = Math.round(numIn(count))
  const draft: Loan | null = useMemo(() => {
    if (principalMinor <= 0 || !Number.isFinite(n) || n < 1 || n > 600 || !start || !first)
      return null
    return {
      ...(editing ??
        ({
          id: '',
          createdAt: 0,
          updatedAt: 0,
          paid: [],
          icon: 'landmark',
          color: '#64748B',
        } as unknown as Loan)),
      kind,
      name: name.trim(),
      lender: lender.trim(),
      principal: principalMinor,
      currency,
      rate: kind === 'credit' ? Math.max(0, numIn(rate) || 0) : 0,
      monthlyFeePct: Math.max(0, numIn(feePct) || 0),
      oneTimeFee: parseAmount(oneTime, currency) ?? 0,
      method: kind === 'installment' ? 'equal' : method,
      fixedPayment: method === 'fixed' ? (parseAmount(fixed, currency) ?? 0) : null,
      count: n,
      startDate: dateOf(start),
      firstPayment: dateOf(first),
      accountId,
      categoryId,
      note: editing?.note ?? '',
    }
  }, [
    principalMinor,
    n,
    start,
    first,
    editing,
    kind,
    name,
    lender,
    currency,
    rate,
    feePct,
    oneTime,
    method,
    fixed,
    accountId,
    categoryId,
  ])

  const preview = draft ? loanState(draft) : null
  const valid =
    !!draft &&
    name.trim() !== '' &&
    (draft.method !== 'fixed' || (draft.fixedPayment ?? 0) > draft.principal * (draft.rate / 1200))
  const hasPast = !editing && !!draft && draft.firstPayment < today
  const m = (v: number) => formatMoney(v, currency, { lang })

  const save = async () => {
    if (!valid || !draft) return
    const cat = categories.find((c) => c.id === categoryId)
    const icon = cat?.icon ?? 'landmark'
    const color = cat?.color ?? '#64748B'
    // keep only paid marks that still exist in the new schedule
    const rows = loanState(draft).schedule.length
    let paid = (editing?.paid ?? []).filter((p) => p.n <= rows)
    if (!editing && pastPaid) paid = pastPaymentsAsPaid(draft)
    const data = { ...draft, icon, color, paid, closedAt: paid.length >= rows ? Date.now() : null }
    let id = editing?.id
    if (editing) await db.loans.update(editing.id, data)
    else {
      const { id: _drop, createdAt: _c, updatedAt: _u, ...rest } = data
      id = await db.loans.add(rest as Loan)
    }
    toast(t('common.saved'))
    close()
    if (id) openLoan(id)
  }

  return (
    <Sheet
      open={!!form}
      onClose={close}
      title={editing ? t(`loans.edit.${kind}`) : t(`loans.new.${kind}`)}
    >
      <div className="flex flex-col gap-4">
        {!editing && (
          <Segmented<LoanKind>
            ariaLabel={t('loans.title')}
            size="sm"
            value={kind}
            onChange={(k) => {
              setKind(k)
              setMethod(k === 'installment' ? 'equal' : 'annuity')
              if (!count || count === '4' || count === '12')
                setCount(k === 'installment' ? '4' : '12')
            }}
            options={[
              { value: 'credit', label: t('loans.kind.credit') },
              { value: 'installment', label: t('loans.kind.installment') },
            ]}
          />
        )}
        <TextField
          label={kind === 'installment' ? t('loans.what') : t('loans.name')}
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder={kind === 'installment' ? 'iPhone 16, ноутбук…' : t('loans.namePlaceholder')}
          maxLength={60}
        />
        <div>
          <TextField
            label={kind === 'installment' ? t('loans.where') : t('loans.lender')}
            value={lender}
            onChange={(e) => setLender(e.target.value)}
            placeholder="monobank"
            maxLength={40}
          />
          <div className="-mx-1 mt-2 flex gap-2 overflow-x-auto px-1">
            {LENDERS.map((l) => (
              <Chip key={l} active={lender === l} onClick={() => setLender(l)}>
                {l}
              </Chip>
            ))}
          </div>
        </div>
        <div className="grid grid-cols-[1fr_auto] items-end gap-3">
          <TextField
            label={kind === 'installment' ? t('loans.price') : t('loans.principal')}
            value={principal}
            onChange={(e) => setPrincipal(e.target.value)}
            inputMode="decimal"
            placeholder="0"
          />
          <div className="flex gap-1.5 pb-1">
            {CURRENCIES.map((c) => (
              <Chip
                key={c}
                active={currency === c}
                onClick={() => {
                  setCurrency(c)
                  setAccountId(null)
                }}
              >
                {c}
              </Chip>
            ))}
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <TextField
            label={t('loans.count')}
            value={count}
            onChange={(e) => setCount(e.target.value.replace(/\D/g, ''))}
            inputMode="numeric"
          />
          {kind === 'credit' ? (
            <TextField
              label={t('loans.rate')}
              value={rate}
              onChange={(e) => setRate(e.target.value)}
              inputMode="decimal"
              placeholder="0"
            />
          ) : (
            <TextField
              label={t('loans.feePct')}
              value={feePct}
              onChange={(e) => setFeePct(e.target.value)}
              inputMode="decimal"
              placeholder="0"
            />
          )}
        </div>
        {kind === 'installment' && (
          <p className="-mt-2 px-1 text-sm text-muted">{t('loans.feeHint')}</p>
        )}

        {kind === 'credit' && (
          <>
            <div>
              <Label>{t('loans.method')}</Label>
              <Segmented<LoanMethod>
                ariaLabel={t('loans.method')}
                size="sm"
                value={method}
                onChange={setMethod}
                options={[
                  { value: 'annuity', label: t('loans.methods.annuity') },
                  { value: 'equal', label: t('loans.methods.equal') },
                  { value: 'fixed', label: t('loans.methods.fixed') },
                ]}
              />
              <p className="mt-1.5 px-1 text-sm text-muted">{t(`loans.methodHint.${method}`)}</p>
            </div>
            {method === 'fixed' && (
              <TextField
                label={`${t('loans.fixed')}, ${currency}`}
                value={fixed}
                onChange={(e) => setFixed(e.target.value)}
                inputMode="decimal"
              />
            )}
            <TextField
              label={t('loans.monthlyFee')}
              value={feePct}
              onChange={(e) => setFeePct(e.target.value)}
              inputMode="decimal"
              placeholder="0"
            />
          </>
        )}
        <TextField
          label={`${t('loans.oneTimeFee')}, ${currency}`}
          value={oneTime}
          onChange={(e) => setOneTime(e.target.value)}
          inputMode="decimal"
          placeholder="0"
        />
        <div className="grid grid-cols-2 gap-3">
          <TextField
            label={kind === 'installment' ? t('loans.bought') : t('loans.issued')}
            type="date"
            value={start}
            onChange={(e) => setStart(e.target.value)}
          />
          <TextField
            label={t('loans.firstPayment')}
            type="date"
            value={first}
            onChange={(e) => setFirst(e.target.value)}
          />
        </div>
        <AccountChips
          value={accountId}
          onChange={setAccountId}
          currency={currency}
          label={t('loans.payFrom')}
          noneLabel={t('loans.noAccount')}
        />
        <CategoryChips
          kind="expense"
          value={categoryId}
          onChange={setCategoryId}
          label={t('tx.category')}
        />

        {hasPast && (
          <div className="flex items-center gap-3 rounded-2xl bg-surface-2/50 p-3 ring-1 ring-line">
            <div className="min-w-0 flex-1">
              <p className="font-medium">{t('loans.pastPaid')}</p>
              <p className="text-sm text-muted">{t('loans.pastPaidHint')}</p>
            </div>
            <Switch checked={pastPaid} onChange={setPastPaid} label={t('loans.pastPaid')} />
          </div>
        )}

        {preview && (
          <div className="grid grid-cols-2 gap-2 rounded-3xl bg-accent/10 p-3 text-sm ring-1 ring-accent/25">
            <div>
              <p className="text-muted">{t('loans.monthly')}</p>
              <p className="tabular font-semibold">{m(preview.schedule[0]?.payment ?? 0)}</p>
            </div>
            <div>
              <p className="text-muted">{t('loans.overpay')}</p>
              <p className="tabular font-semibold">{m(preview.overpay)}</p>
            </div>
            <div className="col-span-2">
              <p className="text-muted">{t('loans.payoff')}</p>
              <p className="font-semibold">
                {format(preview.payoff, 'd MMMM yyyy', { locale: dfLocale(lang) })}
              </p>
            </div>
          </div>
        )}

        <PrimaryButton disabled={!valid} onClick={() => void save()}>
          <Check size={18} />
          {t('common.save')}
        </PrimaryButton>
      </div>
    </Sheet>
  )
}

function Stat({ label, children, tone }: { label: string; children: ReactNode; tone?: string }) {
  return (
    <div className="rounded-2xl bg-surface-2/50 p-3 ring-1 ring-line">
      <p className="text-sm text-muted">{label}</p>
      <p className={`tabular font-semibold ${tone ?? ''}`}>{children}</p>
    </div>
  )
}

/** Credit / installment details: what is left, next payment, schedule with "paid" marks. */
export function LoanDetails() {
  const { t, i18n } = useTranslation()
  const lang = i18n.language
  const id = usePaymentSheets((s) => s.loanId)
  const openLoan = usePaymentSheets((s) => s.openLoan)
  const editLoan = usePaymentSheets((s) => s.editLoan)
  const { rates } = useRates()
  const l = useLiveQuery(() => (id ? db.loans.get(id) : undefined), [id])
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [showAll, setShowAll] = useState(false)

  useEffect(() => {
    setConfirmDelete(false)
    setShowAll(false)
  }, [id])

  if (!l) return null
  const s = loanState(l)
  const m = (v: number) => formatMoney(v, l.currency, { lang })
  const dayFmt = (ms: number) => format(ms, 'd MMM yyyy', { locale: dfLocale(lang) })
  const paidSet = new Set(l.paid.map((p) => p.n))
  const note = (n: number) => `${l.name} · ${n}/${s.schedule.length}`

  const pay = async (n: number) => {
    await payLoan(db, l, n, { accountId: l.accountId ?? null, note: note(n) }, rates)
    toast(l.accountId ? t('loans.paidToast') : t('loans.markedToast'))
  }

  const firstUnpaid = s.schedule.findIndex((r) => !paidSet.has(r.n))
  const rows = showAll
    ? s.schedule
    : s.schedule.slice(
        Math.max(0, (firstUnpaid < 0 ? s.schedule.length : firstUnpaid) - 2),
        (firstUnpaid < 0 ? s.schedule.length : firstUnpaid) + 6,
      )

  return (
    <>
      <Sheet open={!!id} onClose={() => openLoan(null)} title={l.name}>
        <div className="flex flex-col gap-4">
          <div className="text-center">
            <p className="text-sm text-muted">
              {[t(`loans.kind.${l.kind}`), l.lender].filter(Boolean).join(' · ')}
            </p>
            <p
              className={`tabular text-4xl font-bold tracking-tight ${s.done ? 'text-income' : ''}`}
            >
              {s.done ? t('loans.repaid') : m(s.left)}
            </p>
            {!s.done && <p className="text-sm text-muted">{t('loans.leftBody')}</p>}
            <div className="mx-auto mt-3 h-2 max-w-xs overflow-hidden rounded-full bg-surface-2">
              <div
                className="h-full rounded-full bg-accent"
                style={{ width: `${(s.paidCount / Math.max(1, s.schedule.length)) * 100}%` }}
              />
            </div>
            <p className="mt-1.5 text-sm text-muted">
              {t('loans.paidOf', { paid: s.paidCount, total: s.schedule.length })}
            </p>
          </div>

          {s.next && (
            <PrimaryButton onClick={() => void pay(s.next!.n)}>
              <CircleCheck size={18} />
              {t('loans.payNext', { amount: m(s.next.payment), date: dayFmt(s.next.date) })}
            </PrimaryButton>
          )}
          {s.next && !l.accountId && (
            <p className="-mt-2 px-1 text-center text-xs text-muted">{t('loans.noAccountHint')}</p>
          )}

          <div className="grid grid-cols-2 gap-2">
            {s.next && (
              <Stat label={t('loans.next')} tone={s.overdue ? 'text-expense' : ''}>
                {dayFmt(s.next.date)}
                {s.overdue && (
                  <span className="block text-xs font-medium">{t('loans.overdue')}</span>
                )}
              </Stat>
            )}
            <Stat label={t('loans.toPay')}>{m(s.toPay)}</Stat>
            <Stat label={t('loans.paidTotal')}>{m(s.paidTotal)}</Stat>
            <Stat label={t('loans.overpay')}>{m(s.overpay)}</Stat>
            <Stat label={t('loans.payoff')}>{dayFmt(s.payoff)}</Stat>
            {l.kind === 'credit' && l.rate > 0 && (
              <Stat label={t('loans.rateShort')}>{String(l.rate).replace('.', ',')}%</Stat>
            )}
            {l.monthlyFeePct > 0 && (
              <Stat label={t('loans.feeShort')}>{String(l.monthlyFeePct).replace('.', ',')}%</Stat>
            )}
          </div>

          <div>
            <Label>{t('loans.schedule')}</Label>
            <div className="flex flex-col gap-1">
              {rows.map((r) => {
                const paid = paidSet.has(r.n)
                return (
                  <button
                    key={r.n}
                    type="button"
                    onClick={() => void (paid ? unpayLoan(db, l, r.n) : pay(r.n))}
                    className={`flex min-h-12 items-center gap-3 rounded-2xl px-3 text-left ring-1 transition-colors ${
                      paid
                        ? 'bg-income/10 ring-income/25'
                        : r.n === s.next?.n
                          ? 'bg-accent/10 ring-accent/40'
                          : 'bg-surface-2/40 ring-line'
                    }`}
                  >
                    <span className="tabular w-7 text-sm text-muted">{r.n}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-medium">{dayFmt(r.date)}</span>
                      {(r.interest > 0 || r.fee > 0) && (
                        <span className="block text-xs text-muted">
                          {t('loans.rowParts', {
                            body: m(r.principal),
                            extra: m(r.interest + r.fee),
                          })}
                        </span>
                      )}
                    </span>
                    <span className="tabular font-semibold">{m(r.payment)}</span>
                    <span
                      className={`grid size-6 place-items-center rounded-full ring-1 ${paid ? 'bg-income text-white ring-income' : 'ring-line'}`}
                    >
                      {paid && <Check size={14} />}
                    </span>
                  </button>
                )
              })}
            </div>
            {rows.length < s.schedule.length && (
              <button
                type="button"
                onClick={() => setShowAll(true)}
                className="mt-2 min-h-11 w-full rounded-2xl text-sm font-medium text-lavender"
              >
                {t('loans.showAll', { count: s.schedule.length })}
              </button>
            )}
            <p className="mt-2 px-1 text-xs text-muted">{t('loans.scheduleHint')}</p>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <PrimaryButton tone="ghost" onClick={() => editLoan(l.id, l.kind)}>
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
        title={t('loans.deleteTitle')}
        confirmLabel={t('common.delete')}
        danger
        onConfirm={async () => {
          await deleteLoan(db, l)
          setConfirmDelete(false)
          openLoan(null)
          toast(t('loans.deleted'))
        }}
        onClose={() => setConfirmDelete(false)}
      >
        <p className="text-sm text-muted">{t('loans.deleteText')}</p>
      </ConfirmSheet>
    </>
  )
}
