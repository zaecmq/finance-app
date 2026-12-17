import { motion } from 'motion/react'
import { useLiveQuery } from 'dexie-react-hooks'
import {
  ArrowRight,
  CalendarDays,
  Check,
  ChevronLeft,
  Hash,
  PencilLine,
  Plus,
  Trash2,
  Type,
  Users,
  BadgePercent,
} from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router-dom'
import { useAccountSheet, useQuickSheet, useTxSheet } from '../../app/nav'
import { learnWords, noteWords, parseQuickLine } from '../quick/parse'
import { ReceiptChip, ReceiptPhoto, ScanProgress } from '../receipt/ReceiptUI'
import { photoForAi, scanReceipt, type ScanStage } from '../receipt/scan'
import { aiReadReceipt, receiptCategories, type AiReceipt } from '../ai/smartInput'
import { aiErrorKey } from '../ai/AiSection'
import { LockedKeyError, NoKeyError, rememberError } from '../assistant/ask'
import { useHare } from '../hare/store'
import { usePrefs } from '../../shared/prefs/store'
import {
  useAccounts,
  useBalances,
  useCategories,
  useCategoryName,
  useTags,
  useTransactions,
} from '../../shared/data/hooks'
import { db } from '../../shared/db/db'
import { getSetting, setSetting, useSetting } from '../../shared/db/settings'
import { ruleKey } from '../monobank/mcc'
import type { Account, Category, Transaction, TransactionType } from '../../shared/db/types'
import { composeDate, shortDayLabel, toDateInput } from '../../shared/lib/dates'
import { decimalsOf, formatMoney, parseAmount, toMajor } from '../../shared/lib/money'
import { convert, impliedRate, rateOf } from '../../shared/lib/rates'
import { ConfirmSheet } from '../../shared/ui/Confirm'
import { Chip, IconBadge, PrimaryButton, TextField } from '../../shared/ui/Field'
import { Segmented } from '../../shared/ui/Segmented'
import { Sheet } from '../../shared/ui/Sheet'
import { toast } from '../../shared/ui/Toast'
import { CategoryForm } from '../categories/CategoryForm'
import { createTag } from '../categories/TagForm'
import { useRates } from '../rates/useRates'
import { addTheyPaid, syncSplitDebt } from '../payments/actions'
import { useDebts } from '../payments/hooks'
import { AmountPad, prettyAmount } from './AmountPad'

type View = 'main' | 'category' | 'from' | 'to' | 'tags'

const toInput = (minor: number, cur: string) => String(toMajor(minor, cur)).replace('.', ',')

export function TransactionSheet() {
  const { t, i18n } = useTranslation()
  const lang = i18n.language
  const sheet = useTxSheet()
  const navigate = useNavigate()
  const showAccountSheet = useAccountSheet((s) => s.show)
  const allAccounts = useAccounts()
  const accounts = allAccounts.filter((a) => !a.archived)
  const balances = useBalances(allAccounts, useTransactions())
  const categories = useCategories()
  const tags = useTags()
  const catName = useCategoryName()
  const { rates } = useRates()
  const lastAccountId = useSetting('tx.lastAccountId')
  const learned = useSetting('quick.learned')
  const showQuick = useQuickSheet((s) => s.show)
  const editing = useLiveQuery(
    () => (sheet.editId ? db.transactions.get(sheet.editId) : undefined),
    [sheet.editId],
  )

  const [type, setType] = useState<TransactionType>('expense')
  const [amount, setAmount] = useState('')
  const [toAmount, setToAmount] = useState('')
  const [active, setActive] = useState<'amount' | 'toAmount' | 'cashback' | 'share'>('amount')
  const [accountId, setAccountId] = useState<string>('')
  const [toAccountId, setToAccountId] = useState<string>('')
  const [day, setDay] = useState(() => toDateInput(Date.now()))
  const [note, setNote] = useState('')
  const [noteOpen, setNoteOpen] = useState(false)
  const [tagIds, setTagIds] = useState<string[]>([])
  const [categoryId, setCategoryId] = useState<string | undefined>()
  const [view, setView] = useState<View>('main')
  const [parentView, setParentView] = useState<string | null>(null)
  const [newTag, setNewTag] = useState('')
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [newCatOpen, setNewCatOpen] = useState(false)
  const [cashback, setCashback] = useState('')
  const [cashbackOpen, setCashbackOpen] = useState(false)
  const [splitOn, setSplitOn] = useState(false)
  const [splitPerson, setSplitPerson] = useState('')
  const [splitPayer, setSplitPayer] = useState<'me' | 'them'>('me')
  const [shareMode, setShareMode] = useState<'half' | 'all' | 'custom'>('half')
  const [share, setShare] = useState('')
  // receipt photo: attached to the operation; exact time from its QR code
  const [photo, setPhoto] = useState<Blob | undefined>()
  const [receiptTime, setReceiptTime] = useState<number | undefined>()
  const [scan, setScan] = useState<{ stage: ScanStage; progress?: number } | null>(null)
  // the receipt the AI read (when it has items of several categories → offer to split)
  const [aiReceipt, setAiReceipt] = useState<AiReceipt | null>(null)
  const [aiBusy, setAiBusy] = useState(false)
  const assistantOn = usePrefs((s) => s.assistant)
  const hasAiKey = !!useSetting('secrets')['ai.gemini']
  const showQuickReceipt = useQuickSheet((s) => s.showReceipt)
  const debts = useDebts()
  const people = useMemo(() => {
    const seen = new Map<string, string>()
    for (const d of debts) {
      const k = d.person.trim().toLowerCase()
      if (k && !seen.has(k)) seen.set(k, d.person.trim())
    }
    return [...seen.values()].slice(0, 6)
  }, [debts])
  const splitDebt = useLiveQuery(
    () => (editing?.splitId ? db.debts.get(editing.splitId) : undefined),
    [editing?.splitId],
  )

  const byId = useMemo(() => new Map(allAccounts.map((a) => [a.id, a])), [allAccounts])
  /** editing an operation or correcting a quick-input draft: pick category, then "Save" */
  const draftMode = !!editing || !!sheet.prefill

  // initialise when opening
  useEffect(() => {
    if (!sheet.open) return
    setView('main')
    setParentView(null)
    setActive('amount')
    setConfirmDelete(false)
    setSplitOn(false)
    setSplitPerson('')
    setSplitPayer('me')
    setShareMode('half')
    setShare('')
    setCashback('')
    setCashbackOpen(false)
    setPhoto(undefined)
    setReceiptTime(undefined)
    setScan(null)
    if (sheet.editId) {
      if (!editing) return
      setType(editing.type)
      setAmount(toInput(editing.amount, editing.currency))
      setAccountId(editing.accountId)
      setToAccountId(editing.toAccountId ?? '')
      const toCur = editing.toAccountId ? byId.get(editing.toAccountId)?.currency : undefined
      setToAmount(editing.toAmount !== undefined && toCur ? toInput(editing.toAmount, toCur) : '')
      setDay(toDateInput(editing.date))
      setNote(editing.note)
      setNoteOpen(!!editing.note)
      setTagIds(editing.tagIds)
      setCategoryId(editing.categoryId)
      setCashback(editing.cashback ? toInput(editing.cashback, editing.currency) : '')
      setCashbackOpen(!!editing.cashback)
      setPhoto(editing.receiptImage)
      return
    }
    const pre = sheet.prefill
    if (pre) {
      setType(pre.type)
      setAmount(toInput(pre.amount, pre.currency))
      setAccountId(pre.accountId ?? accounts[0]?.id ?? '')
      setToAccountId(pre.toAccountId ?? accounts.find((a) => a.id !== pre.accountId)?.id ?? '')
      const toCur = pre.toAccountId ? byId.get(pre.toAccountId)?.currency : undefined
      setToAmount(pre.toAmount !== undefined && toCur ? toInput(pre.toAmount, toCur) : '')
      setDay(toDateInput(pre.date))
      setNote(pre.note)
      setNoteOpen(!!pre.note)
      setTagIds([])
      setCategoryId(pre.categoryId)
      return
    }
    const first =
      (sheet.accountId && byId.get(sheet.accountId)?.id) ||
      (lastAccountId && accounts.find((a) => a.id === lastAccountId)?.id) ||
      accounts[0]?.id ||
      ''
    setType(sheet.type)
    setAmount('')
    setToAmount('')
    setAccountId(first)
    setToAccountId(accounts.find((a) => a.id !== first)?.id ?? '')
    setDay(toDateInput(Date.now()))
    setNote('')
    setNoteOpen(false)
    setTagIds([])
    setCategoryId(undefined)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- run on open / when the record loads
  }, [sheet.open, sheet.editId, editing?.id, sheet.prefill])

  // editing a shared expense: show who and their part
  useEffect(() => {
    if (!sheet.open || !editing?.splitShare || !splitDebt || splitDebt.deletedAt) return
    setSplitOn(true)
    setSplitPerson(splitDebt.person)
    setSplitPayer('me')
    const half = Math.floor(editing.amount / 2)
    setShareMode(editing.splitShare === half ? 'half' : 'custom')
    setShare(toInput(editing.splitShare, editing.currency))
  }, [sheet.open, editing?.id, editing?.splitShare, editing?.amount, editing?.currency, splitDebt])

  const account = byId.get(accountId)
  const toAccount = byId.get(toAccountId)
  const currency = account?.currency ?? 'UAH'
  const toCurrency = toAccount?.currency ?? currency
  const isTransfer = type === 'transfer'
  const cross = isTransfer && !!toAccount && toCurrency !== currency

  const amountMinor = parseAmount(amount || '0', currency) ?? 0
  const suggestedTo = cross ? convert(amountMinor, currency, toCurrency, rates) : null
  const toAmountMinor = cross
    ? toAmount
      ? (parseAmount(toAmount, toCurrency) ?? 0)
      : (suggestedTo ?? 0)
    : undefined

  const kind = type === 'income' ? 'income' : 'expense'
  const topCats = categories.filter((c) => c.kind === kind && !c.parentId)
  const childrenOf = (id: string) => categories.filter((c) => c.parentId === id)
  const category = categoryId ? categories.find((c) => c.id === categoryId) : undefined

  const isExpense = type === 'expense'
  const cashbackMinor =
    isExpense && cashbackOpen ? (parseAmount(cashback || '0', currency) ?? 0) : 0
  const shared = isExpense && splitOn
  /** their part when I paid; my part when they paid */
  const shareMinor = !shared
    ? 0
    : shareMode === 'all'
      ? amountMinor
      : shareMode === 'half'
        ? splitPayer === 'me'
          ? Math.floor(amountMinor / 2)
          : amountMinor - Math.floor(amountMinor / 2)
        : (parseAmount(share || '0', currency) ?? 0)
  const splitValid =
    !shared || (splitPerson.trim() !== '' && shareMinor > 0 && shareMinor <= amountMinor)
  const theyPaid = shared && splitPayer === 'them' && !editing

  const canContinue =
    !!account &&
    amountMinor > 0 &&
    splitValid &&
    cashbackMinor >= 0 &&
    (!isTransfer ||
      (!!toAccount && toAccountId !== accountId && (!cross || (toAmountMinor ?? 0) > 0)))

  const changeType = (tp: TransactionType) => {
    setType(tp)
    if (category && category.kind !== (tp === 'income' ? 'income' : 'expense'))
      setCategoryId(undefined)
    if (tp === 'transfer' && (!toAccountId || toAccountId === accountId))
      setToAccountId(accounts.find((a) => a.id !== accountId)?.id ?? '')
    setActive('amount')
  }

  /** photo → the AI reads the receipt: total, date, shop, category (and items for a split) */
  const onAiReceipt = async (file: File) => {
    setAiBusy(true)
    setAiReceipt(null)
    useHare.getState().react('thinking', 0)
    try {
      const { photo: small, base64 } = await photoForAi(file)
      const r = await aiReadReceipt(base64, {
        accounts,
        categories,
        catName,
        defaultAccountId: accountId,
        rates,
        lang,
      })
      if (r.kind === 'other' || !(r.total > 0)) {
        useHare.getState().react('surprised', 2400)
        toast(t('smart.notReceipt'), 'error')
        return
      }
      setPhoto(small)
      const minor = Math.round(r.total * 10 ** decimalsOf(r.currency))
      const inAcc = r.currency === currency ? minor : convert(minor, r.currency, currency, rates)
      if (inAcc) {
        setAmount(toInput(inAcc, currency))
        setActive('amount')
      }
      if (r.date) {
        setDay(toDateInput(r.date))
        setReceiptTime(r.date)
      }
      if (r.store) {
        setNote(r.store)
        setNoteOpen(true)
      }
      if (r.categoryId) setCategoryId(r.categoryId)
      if (receiptCategories(r) > 1) setAiReceipt(r)
      useHare.getState().react('happy', 2400)
      toast(t('smart.formDone', { amount: formatMoney(minor, r.currency, { lang }) }))
    } catch (e) {
      rememberError(e)
      useHare.getState().react('sad', 3000)
      toast(
        e instanceof NoKeyError
          ? t('assistant.noKey')
          : e instanceof LockedKeyError
            ? t('assistant.locked')
            : t(aiErrorKey(e)),
        'error',
      )
    } finally {
      setAiBusy(false)
    }
  }

  /** photo of a receipt → amount, date, shop (note) and a category guess */
  const onReceipt = async (file: File) => {
    setScan({ stage: 'qr' })
    try {
      const r = await scanReceipt(file, (stage, progress) => setScan({ stage, progress }))
      setPhoto(r.photo)
      if (r.amount) {
        setAmount(toInput(r.amount, currency))
        setActive('amount')
      }
      if (r.date) {
        setDay(toDateInput(r.date))
        setReceiptTime(r.date)
      }
      if (r.store && !note.trim()) {
        setNote(r.store)
        setNoteOpen(true)
      }
      // a known chain gives the category; otherwise guess from the name like quick input does
      const byChain = r.categoryKey
        ? categories.find((c) => c.builtinKey === r.categoryKey && c.kind === 'expense')?.id
        : undefined
      if (byChain && !categoryId) setCategoryId(byChain)
      else if (r.store && !categoryId) {
        const guess = parseQuickLine(`${r.store} 1`, {
          accounts,
          categories,
          learned,
          defaultAccountId: accountId,
          rates,
        })?.categoryId
        if (guess && categories.find((c) => c.id === guess)?.kind === 'expense')
          setCategoryId(guess)
      }
      toast(
        r.amount
          ? t(r.from === 'qr' ? 'receipt.okQr' : 'receipt.okText', {
              amount: formatMoney(r.amount, currency, { lang }),
            })
          : t('receipt.noAmount'),
        r.amount ? undefined : 'error',
      )
    } catch {
      toast(t('receipt.failed'), 'error')
    } finally {
      setScan(null)
    }
  }

  const save = async (catOverride?: string | null) => {
    if (!canContinue || !account) return
    const cat = catOverride === undefined ? categoryId : (catOverride ?? undefined)
    const catLabel = catName(cat ? categories.find((c) => c.id === cat) : undefined)
    const debtNote = note.trim() ? `${catLabel} · ${note.trim()}` : catLabel
    if (theyPaid) {
      // nothing left my account yet: remember that I owe my part
      await addTheyPaid(db, {
        person: splitPerson,
        myShare: shareMinor,
        currency,
        date: composeDate(day),
        note: debtNote,
        categoryId: cat,
      })
      toast(
        t('split.theyPaidSaved', {
          person: splitPerson.trim(),
          amount: formatMoney(shareMinor, currency, { lang }),
        }),
      )
      sheet.hide()
      return
    }
    const fxRate =
      currency === 'UAH'
        ? undefined
        : editing && editing.currency === currency && editing.fxRate
          ? editing.fxRate
          : rateOf(currency, rates)
    const data: Omit<Transaction, 'id' | 'createdAt' | 'updatedAt'> = {
      type,
      accountId,
      toAccountId: isTransfer ? toAccountId : undefined,
      amount: amountMinor,
      currency,
      toAmount: cross ? toAmountMinor : undefined,
      fxRate,
      categoryId: isTransfer ? undefined : cat,
      tagIds,
      note: note.trim(),
      date: composeDate(day, receiptTime ?? editing?.date ?? sheet.prefill?.date),
      source: editing?.source ?? (photo ? 'receipt' : sheet.prefill ? 'quick_text' : 'manual'),
      receiptImage: photo,
      cashback: cashbackMinor > 0 ? cashbackMinor : undefined,
      splitShare: shared ? shareMinor : undefined,
    }
    const txId = editing ? editing.id : await db.transactions.add(data as Transaction)
    // shared expense I paid → "they owe me" debt, kept in sync with the operation
    const splitId =
      shared || editing?.splitId
        ? await syncSplitDebt(
            db,
            { splitId: editing?.splitId, currency, date: data.date, note: debtNote },
            shared ? { person: splitPerson, share: shareMinor } : null,
          )
        : undefined
    if (editing) await db.transactions.update(editing.id, { ...data, splitId })
    else if (splitId) await db.transactions.update(txId, { splitId })
    // remember which category these words mean, so quick input guesses it next time:
    // a corrected quick-input draft, a new operation with a short note, or a changed category
    if (!isTransfer && cat) {
      const words = sheet.prefill?.words.length ? sheet.prefill.words : noteWords(note)
      const changed = sheet.prefill
        ? cat !== sheet.prefill.categoryId
        : !editing || editing.categoryId !== cat
      if (words.length && changed) void setSetting('quick.learned', learnWords(learned, words, cat))
    }
    // a bank operation moved to another category → import uses it next time for this shop
    if (editing?.source === 'monobank' && !isTransfer && cat && editing.categoryId !== cat) {
      const key = ruleKey(editing.note.split(' — ')[0])
      if (key)
        void getSetting('mono.rules').then((r) => setSetting('mono.rules', { ...r, [key]: cat }))
    }
    void setSetting('tx.lastAccountId', accountId)
    toast(editing ? t('common.saved') : t('tx.added'))
    sheet.hide()
  }

  const remove = async () => {
    if (!editing) return
    await db.transactions.update(editing.id, { deletedAt: Date.now() })
    if (editing.splitId && editing.splitShare)
      await syncSplitDebt(
        db,
        { splitId: editing.splitId, currency, date: editing.date, note: '' },
        null,
      )
    setConfirmDelete(false)
    toast(t('tx.deleted'))
    sheet.hide()
  }

  const pickCategory = (c: Category | null) => {
    if (!c) {
      setCategoryId(undefined)
      if (draftMode) setView('main')
      else void save(null)
      return
    }
    if (!parentView && childrenOf(c.id).length > 0) {
      setParentView(c.id)
      return
    }
    setCategoryId(c.id)
    if (draftMode) {
      setParentView(null)
      setView('main')
    } else void save(c.id)
  }

  const title =
    view === 'category'
      ? t('tx.chooseCategory')
      : view === 'from'
        ? isTransfer
          ? t('tx.fromAccount')
          : t('tx.account')
        : view === 'to'
          ? t('tx.toAccount')
          : view === 'tags'
            ? t('tags.title')
            : editing
              ? t('tx.edit')
              : t(`tx.new.${type}`)

  const back =
    view !== 'main' ? (
      <button
        type="button"
        aria-label={t('common.back')}
        onClick={() => (parentView ? setParentView(null) : setView('main'))}
        className="-ml-2 grid size-10 place-items-center rounded-full hover:bg-surface-2"
      >
        <ChevronLeft size={22} />
      </button>
    ) : undefined

  const accountChip = (a: Account | undefined, onClick: () => void, label?: string) => (
    <button
      type="button"
      onClick={onClick}
      className="flex min-h-12 min-w-0 flex-1 items-center gap-2.5 rounded-2xl bg-surface-2/70 px-3 py-2 text-left ring-1 ring-line hover:bg-surface-2"
    >
      {a ? <IconBadge icon={a.icon} color={a.color} size={32} /> : null}
      <span className="min-w-0">
        {label && <span className="block text-[11px] text-muted">{label}</span>}
        <span className="block truncate text-sm font-medium">
          {a?.name ?? t('tx.chooseAccount')}
        </span>
      </span>
    </button>
  )

  /** cashback / custom share are typed on the same keypad — boxes show which one is active */
  const extraInputs = isExpense && (cashbackOpen || (splitOn && shareMode === 'custom'))

  const smallBox = (which: 'cashback' | 'share', value: string, label: string) => {
    const isActive = active === which
    return (
      <button
        type="button"
        onClick={() => setActive(which)}
        className={`flex min-h-12 w-full items-center justify-between gap-3 rounded-2xl px-3 py-2 transition-colors ${
          isActive ? 'bg-accent/15 ring-1 ring-accent/50' : 'bg-surface-2/50 ring-1 ring-line'
        }`}
      >
        <span className="text-sm text-muted">{label}</span>
        <span className={`tabular text-xl font-bold ${value ? '' : 'text-muted/60'}`}>
          {value ? prettyAmount(value) : '0'}
          <span className="ml-1.5 text-xs font-semibold text-muted">{currency}</span>
        </span>
      </button>
    )
  }

  const amountBox = (
    which: 'amount' | 'toAmount',
    value: string,
    cur: string,
    label?: string,
    placeholder?: string,
  ) => {
    const isActive = active === which
    const color = isTransfer ? 'text-text' : type === 'income' ? 'text-income' : 'text-expense'
    return (
      <button
        type="button"
        onClick={() => setActive(which)}
        className={`w-full rounded-2xl px-3 py-2 text-center transition-colors ${
          cross || extraInputs
            ? isActive
              ? 'bg-accent/15 ring-1 ring-accent/50'
              : 'ring-1 ring-line'
            : ''
        }`}
      >
        {label && <span className="block text-xs text-muted">{label}</span>}
        <span
          className={`tabular block truncate font-bold tracking-tight ${cross ? 'text-3xl' : 'text-5xl'} ${value ? color : 'text-muted/60'}`}
        >
          {value ? prettyAmount(value) : (placeholder ?? '0')}
          <span className="ml-2 text-[0.55em] font-semibold text-muted">{cur}</span>
        </span>
      </button>
    )
  }

  // ---------- sub views ----------
  const accountList = (onPick: (id: string) => void, exclude?: string) => (
    <div className="flex flex-col gap-1">
      {accounts
        .filter((a) => a.id !== exclude)
        .map((a) => (
          <button
            key={a.id}
            type="button"
            onClick={() => {
              onPick(a.id)
              setView('main')
            }}
            className="flex min-h-14 items-center gap-3 rounded-2xl px-2 py-2 text-left hover:bg-surface-2/60"
          >
            <IconBadge icon={a.icon} color={a.color} size={40} />
            <span className="min-w-0 flex-1 truncate font-medium">{a.name}</span>
            <span className="tabular text-sm text-muted">
              {formatMoney(balances.get(a.id) ?? 0, a.currency, { lang })}
            </span>
          </button>
        ))}
      <button
        type="button"
        onClick={() => showAccountSheet()}
        className="flex min-h-12 items-center gap-3 rounded-2xl px-2 text-left font-medium text-lavender hover:bg-surface-2/60"
      >
        <span className="grid size-10 place-items-center rounded-2xl bg-accent/15">
          <Plus size={20} />
        </span>
        {t('accounts.new')}
      </button>
    </div>
  )

  const categoryGrid = () => {
    const list = parentView ? childrenOf(parentView) : topCats
    const parent = parentView ? categories.find((c) => c.id === parentView) : undefined
    const cell = (
      c: Category | null,
      label: string,
      icon: string,
      color: string,
      selected: boolean,
    ) => (
      <button
        key={c?.id ?? label}
        type="button"
        onClick={() => pickCategory(c)}
        className={`flex flex-col items-center gap-1.5 rounded-2xl px-1 py-2.5 transition-colors hover:bg-surface-2/60 ${
          selected ? 'bg-accent/15 ring-1 ring-accent/50' : ''
        }`}
      >
        <IconBadge icon={icon} color={color} size={48} />
        <span className="line-clamp-2 text-center text-[12px] leading-tight font-medium">
          {label}
        </span>
      </button>
    )
    return (
      <div className="grid grid-cols-4 gap-1">
        {parent &&
          cell(
            parent,
            t('tx.wholeCategory', { name: catName(parent) }),
            parent.icon,
            parent.color,
            categoryId === parent.id,
          )}
        {list.map((c) =>
          cell(
            c,
            catName(c),
            c.icon,
            c.color,
            categoryId === c.id || (!parentView && !!category && category.parentId === c.id),
          ),
        )}
        {!parentView && cell(null, t('tx.noCategory'), 'circle-ellipsis', '#94A3B8', false)}
        <button
          type="button"
          onClick={() => setNewCatOpen(true)}
          className="flex flex-col items-center gap-1.5 rounded-2xl px-1 py-2.5 text-lavender transition-colors hover:bg-surface-2/60"
        >
          <span className="grid size-12 place-items-center rounded-2xl border border-dashed border-accent/60">
            <Plus size={22} />
          </span>
          <span className="line-clamp-2 text-center text-[12px] leading-tight font-medium">
            {parentView ? t('categories.addSub') : t('categories.new')}
          </span>
        </button>
      </div>
    )
  }

  const tagsView = () => (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap gap-2">
        {tags.map((tg) => (
          <Chip
            key={tg.id}
            color={tg.color}
            active={tagIds.includes(tg.id)}
            onClick={() =>
              setTagIds((ids) =>
                ids.includes(tg.id) ? ids.filter((i) => i !== tg.id) : [...ids, tg.id],
              )
            }
          >
            #{tg.name}
          </Chip>
        ))}
        {tags.length === 0 && <p className="text-sm text-muted">{t('tags.empty')}</p>}
      </div>
      <form
        className="flex gap-2"
        onSubmit={async (e) => {
          e.preventDefault()
          if (!newTag.trim()) return
          const id = await createTag(newTag)
          setTagIds((ids) => [...ids, id])
          setNewTag('')
        }}
      >
        <div className="flex-1">
          <TextField
            value={newTag}
            onChange={(e) => setNewTag(e.target.value)}
            placeholder={t('tags.placeholder')}
            maxLength={24}
          />
        </div>
        <button
          type="submit"
          aria-label={t('tags.new')}
          className="grid size-12 place-items-center rounded-2xl bg-accent text-accent-contrast disabled:opacity-40"
          disabled={!newTag.trim()}
        >
          <Plus size={20} />
        </button>
      </form>
      <PrimaryButton onClick={() => setView('main')}>
        <Check size={18} />
        {t('common.done')}
      </PrimaryButton>
    </div>
  )

  // ---------- main view ----------
  const mainView = () => {
    if (accounts.length === 0 && !editing) {
      return (
        <div className="flex flex-col items-center gap-4 py-6 text-center">
          <p className="text-muted">{t('tx.needAccount')}</p>
          <PrimaryButton onClick={() => showAccountSheet()}>
            <Plus size={20} />
            {t('accounts.new')}
          </PrimaryButton>
        </div>
      )
    }
    const rate =
      cross && amountMinor > 0 && (toAmountMinor ?? 0) > 0
        ? impliedRate(amountMinor, currency, toAmountMinor!, toCurrency)
        : 0
    const selectedTags = tags.filter((tg) => tagIds.includes(tg.id))
    return (
      <div className="flex flex-col gap-3">
        <Segmented<TransactionType>
          ariaLabel={t('tx.type')}
          value={type}
          onChange={changeType}
          size="sm"
          options={[
            { value: 'expense', label: t('actions.expense') },
            { value: 'income', label: t('actions.income') },
            { value: 'transfer', label: t('actions.transfer') },
          ]}
        />

        {cross ? (
          <div className="flex flex-col gap-2">
            {amountBox('amount', amount, currency, t('tx.give'))}
            {amountBox(
              'toAmount',
              toAmount,
              toCurrency,
              t('tx.receive'),
              suggestedTo !== null ? prettyAmount(toInput(suggestedTo, toCurrency)) : '0',
            )}
            {rate > 0 && (
              <p className="tabular text-center text-xs text-muted">
                1 {rate >= 1 ? currency : toCurrency} ={' '}
                {(rate >= 1 ? rate : 1 / rate).toLocaleString(lang, { maximumFractionDigits: 4 })}{' '}
                {rate >= 1 ? toCurrency : currency}
              </p>
            )}
          </div>
        ) : (
          <div className="py-1">{amountBox('amount', amount, currency)}</div>
        )}

        {isTransfer ? (
          <div className="flex items-center gap-2">
            {accountChip(account, () => setView('from'), t('tx.from'))}
            <ArrowRight size={18} className="shrink-0 text-muted" aria-hidden />
            {accountChip(toAccount, () => setView('to'), t('tx.to'))}
          </div>
        ) : (
          <div className="flex gap-2">
            {accountChip(account, () => setView('from'), t('tx.account'))}
            {draftMode && (
              <button
                type="button"
                onClick={() => setView('category')}
                className="flex min-h-12 min-w-0 flex-1 items-center gap-2.5 rounded-2xl bg-surface-2/70 px-3 py-2 text-left ring-1 ring-line hover:bg-surface-2"
              >
                <IconBadge
                  icon={category?.icon ?? 'circle-ellipsis'}
                  color={category?.color ?? '#94A3B8'}
                  size={32}
                />
                <span className="min-w-0">
                  <span className="block text-[11px] text-muted">{t('tx.category')}</span>
                  <span className="block truncate text-sm font-medium">{catName(category)}</span>
                </span>
              </button>
            )}
          </div>
        )}

        <div className="flex flex-wrap gap-2">
          {!draftMode && (
            <Chip
              onClick={() => {
                sheet.hide()
                showQuick()
              }}
            >
              <Type size={16} aria-hidden />
              {t('quick.chip')}
            </Chip>
          )}
          <label className="relative">
            <Chip>
              <CalendarDays size={16} aria-hidden />
              {shortDayLabel(composeDate(day), lang, {
                today: t('dates.today'),
                yesterday: t('dates.yesterday'),
              })}
            </Chip>
            <input
              type="date"
              aria-label={t('tx.date')}
              value={day}
              onChange={(e) => e.target.value && setDay(e.target.value)}
              className="absolute inset-0 cursor-pointer opacity-0"
            />
          </label>
          {isExpense && <ReceiptChip busy={!!scan} onFile={(f) => void onReceipt(f)} />}
          {isExpense && assistantOn && (
            <ReceiptChip
              busy={aiBusy}
              ai
              blocked={() => {
                if (hasAiKey) return false
                toast(t('smart.needKey'))
                sheet.hide()
                setTimeout(() => navigate('/settings/ai'), 300)
                return true
              }}
              onFile={(f) => void onAiReceipt(f)}
            />
          )}
          <Chip active={noteOpen || !!note} onClick={() => setNoteOpen((v) => !v)}>
            <PencilLine size={16} aria-hidden />
            {t('tx.note')}
          </Chip>
          <Chip active={selectedTags.length > 0} onClick={() => setView('tags')}>
            <Hash size={16} aria-hidden />
            {selectedTags.length ? selectedTags.map((tg) => tg.name).join(', ') : t('tags.title')}
          </Chip>
          {isExpense && (
            <Chip
              active={splitOn}
              onClick={() => {
                const on = !splitOn
                setSplitOn(on)
                if (on && !splitPerson && people.length === 1) setSplitPerson(people[0]!)
                if (!on && active === 'share') setActive('amount')
              }}
            >
              <Users size={16} aria-hidden />
              {t('split.chip')}
            </Chip>
          )}
          {isExpense && (
            <Chip
              active={cashbackOpen}
              onClick={() => {
                const on = !cashbackOpen
                setCashbackOpen(on)
                setActive(on ? 'cashback' : 'amount')
              }}
            >
              <BadgePercent size={16} aria-hidden />
              {t('tx.cashback')}
            </Chip>
          )}
        </div>

        {scan && <ScanProgress stage={scan.stage} progress={scan.progress} />}
        {aiBusy && <ScanProgress stage="reading" ai />}
        {aiReceipt && !aiBusy && (
          <PrimaryButton
            tone="ghost"
            onClick={() => {
              const r = aiReceipt
              setAiReceipt(null)
              sheet.hide()
              setTimeout(() => showQuickReceipt({ r, photo: photo ?? undefined, split: true }), 300)
            }}
          >
            {t('smart.formSplit', { count: receiptCategories(aiReceipt) })}
          </PrimaryButton>
        )}
        {photo && !scan && (
          <ReceiptPhoto
            blob={photo}
            onRemove={() => {
              setPhoto(undefined)
              setReceiptTime(undefined)
            }}
          />
        )}

        {(noteOpen || note) && (
          <TextField
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder={t('tx.notePlaceholder')}
            maxLength={140}
          />
        )}

        {isExpense && cashbackOpen && smallBox('cashback', cashback, t('tx.cashback'))}

        {shared && (
          <div className="flex flex-col gap-2.5 rounded-3xl bg-surface-2/40 p-3 ring-1 ring-line">
            <TextField
              value={splitPerson}
              onChange={(e) => setSplitPerson(e.target.value)}
              placeholder={t('split.personPlaceholder')}
              aria-label={t('split.person')}
              maxLength={40}
            />
            {people.length > 0 && (
              <div className="-mx-1 flex gap-2 overflow-x-auto px-1">
                {people.map((p) => (
                  <Chip
                    key={p}
                    active={splitPerson.trim().toLowerCase() === p.toLowerCase()}
                    onClick={() => setSplitPerson(p)}
                  >
                    {p}
                  </Chip>
                ))}
              </div>
            )}
            {!editing && (
              <Segmented<'me' | 'them'>
                ariaLabel={t('split.payer')}
                size="sm"
                value={splitPayer}
                onChange={(v) => {
                  setSplitPayer(v)
                  if (shareMode === 'custom') setShare('')
                }}
                options={[
                  { value: 'me', label: t('split.iPaid') },
                  { value: 'them', label: t('split.theyPaid') },
                ]}
              />
            )}
            <div className="flex flex-wrap gap-2">
              <Chip active={shareMode === 'half'} onClick={() => setShareMode('half')}>
                50 / 50
              </Chip>
              <Chip active={shareMode === 'all'} onClick={() => setShareMode('all')}>
                {splitPayer === 'me' ? t('split.allTheirs') : t('split.allMine')}
              </Chip>
              <Chip
                active={shareMode === 'custom'}
                onClick={() => {
                  setShareMode('custom')
                  setActive('share')
                }}
              >
                {t('split.custom')}
              </Chip>
            </div>
            {shareMode === 'custom' &&
              smallBox(
                'share',
                share,
                splitPayer === 'me' ? t('split.theirPart') : t('split.myPart'),
              )}
            {amountMinor > 0 && splitPerson.trim() && shareMinor > 0 && (
              <p
                className={`px-1 text-sm ${shareMinor > amountMinor ? 'text-expense' : 'text-muted'}`}
              >
                {shareMinor > amountMinor
                  ? t('split.tooMuch')
                  : splitPayer === 'me'
                    ? t('split.hintMe', {
                        person: splitPerson.trim(),
                        amount: formatMoney(shareMinor, currency, { lang }),
                        mine: formatMoney(amountMinor - shareMinor, currency, { lang }),
                      })
                    : t('split.hintThem', {
                        person: splitPerson.trim(),
                        amount: formatMoney(shareMinor, currency, { lang }),
                      })}
              </p>
            )}
          </div>
        )}

        <AmountPad
          value={{ amount, toAmount, cashback, share }[active]}
          onChange={
            { amount: setAmount, toAmount: setToAmount, cashback: setCashback, share: setShare }[
              active
            ]
          }
          decimals={decimalsOf(active === 'toAmount' ? toCurrency : currency)}
          enabled={sheet.open && view === 'main'}
        />
      </div>
    )
  }

  const footer =
    view === 'main' ? (
      <div className="flex gap-2">
        {editing && (
          <button
            type="button"
            onClick={() => setConfirmDelete(true)}
            aria-label={t('common.delete')}
            className="grid size-12 shrink-0 place-items-center rounded-2xl bg-expense/12 text-expense ring-1 ring-expense/30 hover:bg-expense/20"
          >
            <Trash2 size={20} />
          </button>
        )}
        <div className="min-w-0 flex-1">
          {isTransfer || draftMode ? (
            <PrimaryButton disabled={!canContinue} onClick={() => void save()}>
              <Check size={18} />
              {t('common.save')}
            </PrimaryButton>
          ) : (
            <PrimaryButton disabled={!canContinue} onClick={() => setView('category')}>
              {t('tx.next')}
              <ArrowRight size={18} />
            </PrimaryButton>
          )}
        </div>
      </div>
    ) : undefined

  return (
    <>
      <Sheet
        open={sheet.open}
        onClose={sheet.hide}
        title={title}
        leading={back}
        footer={footer}
        onBack={
          view !== 'main' ? () => (parentView ? setParentView(null) : setView('main')) : undefined
        }
      >
        <motion.div
          key={`${view}-${parentView ?? ''}`}
          initial={{ opacity: 0, x: view === 'main' ? -16 : 16 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
        >
          {view === 'main' && mainView()}
          {view === 'category' && categoryGrid()}
          {view === 'from' && accountList(setAccountId)}
          {view === 'to' && accountList(setToAccountId, accountId)}
          {view === 'tags' && tagsView()}
        </motion.div>
      </Sheet>
      <CategoryForm
        open={newCatOpen}
        onClose={() => setNewCatOpen(false)}
        category={null}
        kind={kind}
        parentId={parentView ?? undefined}
        onCreated={(id) => {
          setParentView(null)
          setCategoryId(id)
          if (draftMode) setView('main')
          else void save(id)
        }}
      />
      <ConfirmSheet
        open={confirmDelete}
        title={t('tx.deleteTitle')}
        confirmLabel={t('common.delete')}
        danger
        onConfirm={() => void remove()}
        onClose={() => setConfirmDelete(false)}
      />
    </>
  )
}
