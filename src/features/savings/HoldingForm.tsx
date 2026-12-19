import { addMonths, format } from 'date-fns'
import { useLiveQuery } from 'dexie-react-hooks'
import { ChevronLeft, FileText, Loader2, Plus, Search, Wallet, X } from 'lucide-react'
import { CHAIN_META } from '../wallets/chains'
import { TON_COLOR } from '../ton/api'
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router-dom'
import { db } from '../../shared/db/db'
import { toDateInput } from '../../shared/lib/dates'
import { intlLocale, parseAmount, toMajor } from '../../shared/lib/money'
import { Chip, IconBadge, Label, PrimaryButton, TextField } from '../../shared/ui/Field'
import { Segmented } from '../../shared/ui/Segmented'
import { Sheet } from '../../shared/ui/Sheet'
import { Switch } from '../../shared/ui/Switch'
import { toast } from '../../shared/ui/Toast'
import { bondCouponDates, bondTotals, formatQty, summarizeLots } from './calc'
import { addOrStack } from './stack'
import { KIND_META, STOCK_META } from './HoldingCard'
import { searchCoins, useCryptoPrices, type CoinHit } from './hooks'
import { parseDepositText, pdfToText } from './pdfDeposit'
import { useHoldingSheets } from './store'
import type { CryptoLot, Holding, HoldingDraft, HoldingKind } from './types'

const KINDS: HoldingKind[] = ['deposit', 'bond', 'earn', 'crypto']
const PLATFORMS: Record<HoldingKind, string[]> = {
  deposit: ['monobank', 'ПриватБанк', 'Ощадбанк', 'ПУМБ'],
  bond: ['monobank', 'Дія', 'ICU', 'ПриватБанк'],
  earn: ['Binance', 'OKX', 'Bybit', 'WhiteBIT'],
  crypto: ['Binance', 'OKX', 'Bybit', 'WhiteBIT', 'Гаманець'],
  exchange: ['BingX'],
}
const CURS: Record<HoldingKind, string[]> = {
  deposit: ['UAH', 'USD', 'EUR'],
  bond: ['UAH', 'USD', 'EUR'],
  earn: ['USDT', 'USDC', 'USD'],
  crypto: ['USD'],
  exchange: ['USD'],
}

const dateFromInput = (s: string) => (s ? new Date(`${s}T00:00`).getTime() : NaN)
const numIn = (s: string) => Number(s.replace(/\s/g, '').replace(',', '.'))
const moneyStr = (minor: number, cur: string) => String(toMajor(minor, cur)).replace('.', ',')
const pct = (v: number) => String(Math.round(v * 10000) / 100).replace('.', ',')

interface FormState {
  name: string
  platform: string
  currency: string
  note: string
  // deposit / earn
  amount: string
  rate: string
  start: string
  termMonths: string
  capitalization: boolean
  payout: 'monthly' | 'end'
  tax: string
  flexible: string // earn end date ('' = flexible)
  accrual: 'daily' | 'weekly' | 'monthly'
  // bond
  isin: string
  quantity: string
  nominal: string
  price: string
  maturity: string
  couponsPerYear: string
  couponDates: string
  // crypto
  coinId: string
  symbol: string
  lots: { qty: string; cost: string }[]
}

function emptyState(kind: HoldingKind): FormState {
  const today = toDateInput(Date.now())
  return {
    name: '',
    platform: kind === 'deposit' || kind === 'bond' ? 'monobank' : '',
    currency: CURS[kind][0],
    note: '',
    amount: '',
    rate: '',
    start: today,
    termMonths: '12',
    capitalization: false,
    payout: 'monthly',
    tax: kind === 'deposit' ? '23' : '0',
    flexible: '',
    accrual: 'daily',
    isin: '',
    quantity: '',
    nominal: '1000',
    price: '',
    maturity: toDateInput(addMonths(Date.now(), 12).getTime()),
    couponsPerYear: '2',
    couponDates: '',
    coinId: '',
    symbol: '',
    lots: [{ qty: '', cost: '' }],
  }
}

function fromHolding(h: Holding): FormState {
  const s = emptyState(h.kind)
  s.name = h.name
  s.platform = h.platform
  s.currency = h.currency
  s.note = h.note
  if (h.kind === 'deposit') {
    Object.assign(s, {
      amount: moneyStr(h.principal, h.currency),
      rate: String(h.rate).replace('.', ','),
      start: toDateInput(h.startDate),
      termMonths: String(h.termMonths),
      capitalization: h.capitalization,
      payout: h.payout,
      tax: pct(h.taxRate),
    })
  } else if (h.kind === 'earn') {
    Object.assign(s, {
      amount: moneyStr(h.amount, h.currency),
      rate: String(h.apr).replace('.', ','),
      start: toDateInput(h.startDate),
      flexible: h.endDate ? toDateInput(h.endDate) : '',
      accrual: h.accrual,
      capitalization: h.compounding,
      tax: pct(h.taxRate),
    })
  } else if (h.kind === 'bond') {
    Object.assign(s, {
      isin: h.isin,
      quantity: String(h.quantity),
      nominal: moneyStr(h.nominal, h.currency),
      price: moneyStr(h.price, h.currency),
      start: toDateInput(h.purchaseDate),
      rate: String(h.couponRate).replace('.', ','),
      couponsPerYear: String(h.couponsPerYear),
      maturity: toDateInput(h.maturityDate),
      couponDates: h.couponDates.map((d) => format(d, 'dd.MM.yyyy')).join(', '),
      tax: pct(h.taxRate),
    })
  } else if (h.kind === 'crypto') {
    Object.assign(s, {
      coinId: h.coinId,
      symbol: h.symbol,
      lots: (h.lots?.length
        ? h.lots
        : [{ qty: h.quantity, cost: Number(h.quantity) * h.avgPrice }]
      ).map((l) => ({
        qty: l.qty,
        cost: l.cost ? String(Math.round(l.cost * 100) / 100).replace('.', ',') : '',
      })),
    })
  }
  return s
}

function parseDateList(s: string): number[] | null {
  const parts = s.split(/[\s,;]+/).filter(Boolean)
  const out: number[] = []
  for (const p of parts) {
    const m = p.match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})$/)
    if (!m) return null
    out.push(new Date(Number(m[3]), Number(m[2]) - 1, Number(m[1])).getTime())
  }
  return out.sort((a, b) => a - b)
}

export function HoldingForm() {
  const { t, i18n } = useTranslation()
  const { formOpen, editId, kind: presetKind, closeForm, addStock } = useHoldingSheets()
  const navigate = useNavigate()
  const editing = useLiveQuery(() => (editId ? db.holdings.get(editId) : undefined), [editId])
  const [kind, setKind] = useState<HoldingKind | null>(null)
  const [f, setF] = useState<FormState>(() => emptyState('deposit'))
  const [pdfBusy, setPdfBusy] = useState(false)
  const [otherOpen, setOtherOpen] = useState(false)
  const [pdfFound, setPdfFound] = useState<string[] | null>(null)
  const [query, setQuery] = useState('')
  const [hits, setHits] = useState<CoinHit[]>([])
  const [searching, setSearching] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)
  const { prices } = useCryptoPrices(kind === 'crypto' && f.coinId ? [f.coinId] : [])
  const livePrice = f.coinId ? prices?.[f.coinId] : undefined

  useEffect(() => {
    if (!formOpen) return
    setPdfFound(null)
    setOtherOpen(false)
    setQuery('')
    setHits([])
    if (editId) {
      if (editing) {
        setKind(editing.kind)
        setF(fromHolding(editing))
      }
      return
    }
    setKind(presetKind)
    setF(emptyState(presetKind ?? 'deposit'))
    // eslint-disable-next-line react-hooks/exhaustive-deps -- reset on open / when the record loads
  }, [formOpen, editId, editing?.id, presetKind])

  // coin search (debounced)
  useEffect(() => {
    if (kind !== 'crypto' || query.trim().length < 2) return
    const id = setTimeout(async () => {
      setSearching(true)
      try {
        setHits(await searchCoins(query.trim()))
      } catch {
        toast(t('savings.form.searchFailed'), 'error')
      } finally {
        setSearching(false)
      }
    }, 450)
    return () => clearTimeout(id)
  }, [query, kind, t])

  const set = (patch: Partial<FormState>) => setF((x) => ({ ...x, ...patch }))
  const chooseKind = (k: HoldingKind) => {
    setKind(k)
    setF(emptyState(k))
  }

  const onPdf = async (file?: File) => {
    if (!file) return
    setPdfBusy(true)
    try {
      const g = parseDepositText(await pdfToText(file))
      setPdfFound(g.found)
      set({
        ...(g.principal ? { amount: moneyStr(g.principal, g.currency ?? f.currency) } : {}),
        ...(g.currency ? { currency: g.currency } : {}),
        ...(g.rate ? { rate: String(g.rate).replace('.', ',') } : {}),
        ...(g.termMonths ? { termMonths: String(g.termMonths) } : {}),
        ...(g.startDate ? { start: toDateInput(g.startDate) } : {}),
        ...(g.capitalization !== undefined ? { capitalization: g.capitalization } : {}),
        ...(g.payout ? { payout: g.payout } : {}),
        ...(g.bank ? { platform: g.bank } : {}),
      })
    } catch {
      toast(t('savings.form.pdfFailed'), 'error')
    } finally {
      setPdfBusy(false)
      if (fileRef.current) fileRef.current.value = ''
    }
  }

  const couponPreview = useMemo(() => {
    if (kind !== 'bond') return null
    const list = f.couponDates.trim() ? parseDateList(f.couponDates) : []
    if (list === null) return { error: true as const }
    const purchase = dateFromInput(f.start)
    const maturity = dateFromInput(f.maturity)
    if (!purchase || !maturity || maturity <= purchase) return null
    const dates = bondCouponDates({
      couponDates: list,
      maturityDate: maturity,
      purchaseDate: purchase,
      couponsPerYear: Number(f.couponsPerYear) || 2,
    }).filter((d) => d > purchase)
    return { error: false as const, dates }
  }, [kind, f.couponDates, f.start, f.maturity, f.couponsPerYear])

  // ---------- build & validate ----------
  const build = (): HoldingDraft | null => {
    if (!kind) return null
    const taxRate = Math.min(100, Math.max(0, numIn(f.tax || '0'))) / 100
    const common = {
      kind,
      name: f.name.trim(),
      platform: f.platform.trim(),
      currency: kind === 'crypto' ? 'USD' : f.currency,
      note: f.note.trim(),
      order: editing?.order ?? 0,
      archived: editing?.archived ?? false,
    }
    if (kind === 'deposit') {
      const principal = parseAmount(f.amount, f.currency)
      const rate = numIn(f.rate)
      const start = dateFromInput(f.start)
      const term = Math.round(numIn(f.termMonths))
      if (!principal || principal <= 0 || !(rate > 0) || !start || !(term > 0)) return null
      return {
        ...common,
        kind,
        name: common.name || t('savings.kinds.deposit'),
        principal,
        rate,
        startDate: start,
        termMonths: term,
        capitalization: f.capitalization,
        payout: f.payout,
        taxRate,
      }
    }
    if (kind === 'earn') {
      const amount = parseAmount(f.amount, f.currency)
      const apr = numIn(f.rate)
      const start = dateFromInput(f.start)
      const end = f.flexible ? dateFromInput(f.flexible) : null
      if (!amount || amount <= 0 || !(apr > 0) || !start || (end !== null && !(end > start)))
        return null
      return {
        ...common,
        kind,
        name: common.name || `${f.currency} Earn`,
        amount,
        apr,
        startDate: start,
        endDate: end,
        accrual: f.accrual,
        compounding: f.capitalization,
        taxRate,
      }
    }
    if (kind === 'bond') {
      const multi =
        editing?.kind === 'bond' && (editing.lots?.length ?? 0) > 1 ? editing.lots! : null
      const quantity = multi ? 1 : Math.round(numIn(f.quantity))
      const nominal = parseAmount(f.nominal, f.currency)
      const price = multi ? 1 : parseAmount(f.price || f.nominal, f.currency)
      const purchase = multi ? Math.min(...multi.map((l) => l.date)) : dateFromInput(f.start)
      const maturity = dateFromInput(f.maturity)
      const couponRate = numIn(f.rate || '0')
      const list = f.couponDates.trim() ? parseDateList(f.couponDates) : []
      if (
        !(quantity > 0) ||
        !nominal ||
        !price ||
        !purchase ||
        !(maturity > purchase) ||
        couponRate < 0 ||
        list === null
      )
        return null
      return {
        ...common,
        kind,
        name: common.name || (f.isin.trim() ? `ОВДП ${f.isin.trim()}` : t('savings.kinds.bond')),
        isin: f.isin.trim(),
        nominal,
        ...(multi
          ? { lots: multi, ...bondTotals(multi) }
          : {
              lots: [{ qty: quantity, price: price!, date: purchase }],
              quantity,
              price: price!,
              purchaseDate: purchase,
            }),
        couponRate,
        couponsPerYear: Math.max(1, Number(f.couponsPerYear) || 2),
        maturityDate: maturity,
        couponDates: list,
        taxRate,
      }
    }
    const filledLots = f.lots.filter((l) => numIn(l.qty) > 0)
    if (filledLots.some((l) => !l.cost.trim())) return null
    const lots: CryptoLot[] = filledLots.map((l) => ({
      qty: formatQty(numIn(l.qty)),
      cost: numIn(l.cost),
    }))
    const sum = summarizeLots(lots)
    if (!f.coinId || !(sum.qty > 0) || lots.some((l) => !(l.cost >= 0))) return null
    return {
      ...common,
      kind: 'crypto',
      name: common.name || f.symbol.toUpperCase(),
      coinId: f.coinId,
      symbol: f.symbol,
      quantity: formatQty(sum.qty),
      avgPrice: sum.avg,
      lots,
    }
  }

  const multiLot = editing?.kind === 'bond' && (editing.lots?.length ?? 0) > 1
  const draft = build()

  const save = async () => {
    if (!draft) return
    if (editing) {
      await db.holdings.update(editing.id, draft as Partial<Holding>)
      toast(t('common.saved'))
    } else {
      const r = await addOrStack(db, { ...draft, order: Date.now() })
      toast(r.stackedInto ? t('savings.stackedInto', { name: r.stackedInto }) : t('common.saved'))
    }
    closeForm()
  }

  const title = editing
    ? t('savings.form.edit')
    : kind
      ? t(`savings.form.new.${kind}`)
      : t('savings.form.choose')

  const back =
    !editing && kind && !presetKind ? (
      <button
        type="button"
        aria-label={t('common.back')}
        onClick={() => setKind(null)}
        className="-ml-2 grid size-10 place-items-center rounded-full hover:bg-surface-2"
      >
        <ChevronLeft size={22} />
      </button>
    ) : undefined

  const chips = (
    label: string,
    options: string[],
    value: string,
    onPick: (v: string) => void,
    free = false,
  ) => {
    const other = free && (otherOpen || (value !== '' && !options.includes(value)))
    return (
      <div>
        <Label>{label}</Label>
        <div className="flex flex-wrap gap-2">
          {options.map((o) => (
            <Chip
              key={o}
              active={!other && value === o}
              onClick={() => {
                setOtherOpen(false)
                onPick(o)
              }}
            >
              {o}
            </Chip>
          ))}
          {free && (
            <Chip
              active={other}
              onClick={() => {
                setOtherOpen(true)
                if (options.includes(value)) onPick('')
              }}
            >
              {t('savings.form.other')}
            </Chip>
          )}
        </div>
        {other && (
          <div className="mt-2">
            <TextField
              value={value}
              onChange={(e) => onPick(e.target.value)}
              placeholder={t('savings.form.platformOther')}
              maxLength={30}
              autoFocus
            />
          </div>
        )}
      </div>
    )
  }

  const row = (a: ReactNode, b: ReactNode) => (
    <div className="grid grid-cols-2 gap-2">
      {a}
      {b}
    </div>
  )

  const toggle = (label: string, hint: string, value: boolean, onChange: (v: boolean) => void) => (
    <div className="flex items-center gap-3 rounded-2xl bg-surface-2/50 p-3 ring-1 ring-line">
      <div className="min-w-0 flex-1">
        <p className="font-medium">{label}</p>
        <p className="text-sm text-muted">{hint}</p>
      </div>
      <Switch checked={value} onChange={onChange} label={label} />
    </div>
  )

  const body = () => {
    if (!kind) {
      return (
        <div className="grid grid-cols-2 gap-2">
          {KINDS.map((k) => (
            <button
              key={k}
              type="button"
              onClick={() => chooseKind(k)}
              className="flex flex-col items-start gap-3 rounded-3xl bg-surface-2/60 p-4 text-left ring-1 ring-line hover:bg-surface-2"
            >
              <IconBadge icon={KIND_META[k].icon} color={KIND_META[k].color} size={44} />
              <span>
                <span className="block font-semibold">{t(`savings.kinds.${k}`)}</span>
                <span className="block text-xs text-muted">{t(`savings.kindHints.${k}`)}</span>
              </span>
            </button>
          ))}
          {[
            {
              id: 'stock',
              meta: STOCK_META,
              go: () => addStock(),
            },
            {
              id: 'exchange',
              meta: KIND_META.exchange,
              go: () => {
                closeForm()
                setTimeout(() => navigate('/bingx'), 300)
              },
            },
            {
              id: 'ton',
              meta: { icon: Wallet, color: TON_COLOR },
              go: () => {
                closeForm()
                setTimeout(() => navigate('/ton'), 300)
              },
            },
            {
              id: 'wallet',
              meta: { icon: Wallet, color: CHAIN_META.evm.color },
              go: () => {
                closeForm()
                setTimeout(() => navigate('/wallets'), 300)
              },
            },
          ].map((x) => (
            <button
              key={x.id}
              type="button"
              onClick={x.go}
              className="flex flex-col items-start gap-3 rounded-3xl bg-surface-2/60 p-4 text-left ring-1 ring-line hover:bg-surface-2"
            >
              <IconBadge icon={x.meta.icon} color={x.meta.color} size={44} />
              <span>
                <span className="block font-semibold">
                  {t(`savings.kinds.${x.id}` as 'savings.kinds.stock')}
                </span>
                <span className="block text-xs text-muted">
                  {t(`savings.kindHints.${x.id}` as 'savings.kindHints.stock')}
                </span>
              </span>
            </button>
          ))}
        </div>
      )
    }

    if (kind === 'crypto') {
      return (
        <>
          {f.coinId ? (
            <div className="flex items-center gap-3 rounded-2xl bg-surface-2/60 p-3 ring-1 ring-line">
              <IconBadge icon={KIND_META.crypto.icon} color={KIND_META.crypto.color} size={40} />
              <div className="min-w-0 flex-1">
                <p className="font-semibold">{f.name || f.symbol.toUpperCase()}</p>
                <p className="text-sm text-muted">{f.symbol.toUpperCase()}</p>
              </div>
              <button
                type="button"
                className="text-sm font-medium text-lavender"
                onClick={() => set({ coinId: '', symbol: '', name: '' })}
              >
                {t('savings.form.change')}
              </button>
            </div>
          ) : (
            <div>
              <Label>{t('savings.form.coin')}</Label>
              <label className="flex min-h-12 items-center gap-2 rounded-2xl bg-surface-2/80 px-3 ring-1 ring-line focus-within:ring-2 focus-within:ring-accent-soft">
                {searching ? (
                  <Loader2 size={18} className="animate-spin text-muted" />
                ) : (
                  <Search size={18} className="text-muted" />
                )}
                <input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="bitcoin, eth, sol…"
                  className="min-w-0 flex-1 bg-transparent text-[15px] outline-none"
                  autoFocus
                />
              </label>
              <div className="mt-2 flex flex-col">
                {hits.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => set({ coinId: c.id, symbol: c.symbol, name: c.name })}
                    className="flex min-h-12 items-center gap-3 rounded-2xl px-2 text-left hover:bg-surface-2/60"
                  >
                    <img src={c.thumb} alt="" className="size-7 rounded-full" loading="lazy" />
                    <span className="flex-1 truncate font-medium">{c.name}</span>
                    <span className="text-sm text-muted">{c.symbol.toUpperCase()}</span>
                  </button>
                ))}
              </div>
            </div>
          )}
          {f.coinId && (
            <div className="flex flex-col gap-2">
              <Label>{t('savings.form.purchases')}</Label>
              {f.lots.map((l, i) => {
                const setLot = (patch: Partial<{ qty: string; cost: string }>) =>
                  set({ lots: f.lots.map((x, j) => (j === i ? { ...x, ...patch } : x)) })
                const q = numIn(l.qty)
                return (
                  <div key={i} className="rounded-2xl bg-surface-2/40 p-2.5 ring-1 ring-line">
                    <div className="grid grid-cols-[1fr_1fr_auto] items-end gap-2">
                      <TextField
                        label={t('savings.form.lotQty', { symbol: f.symbol.toUpperCase() })}
                        inputMode="decimal"
                        value={l.qty}
                        onChange={(e) => setLot({ qty: e.target.value })}
                        placeholder="0.01"
                      />
                      <TextField
                        label={t('savings.form.lotCost')}
                        inputMode="decimal"
                        value={l.cost}
                        onChange={(e) => setLot({ cost: e.target.value })}
                        placeholder="600"
                      />
                      <button
                        type="button"
                        aria-label={t('common.delete')}
                        disabled={f.lots.length === 1}
                        onClick={() => set({ lots: f.lots.filter((_, j) => j !== i) })}
                        className="grid size-12 place-items-center rounded-2xl text-muted hover:bg-surface-2 disabled:opacity-20"
                      >
                        <X size={18} />
                      </button>
                    </div>
                    {livePrice !== undefined && q > 0 && !l.cost && (
                      <button
                        type="button"
                        onClick={() =>
                          setLot({
                            cost: String(Math.round(q * livePrice * 100) / 100).replace('.', ','),
                          })
                        }
                        className="mt-1.5 px-1 text-xs font-medium text-lavender"
                      >
                        {t('savings.form.atCurrentPrice', {
                          value: Math.round(q * livePrice * 100) / 100,
                        })}
                      </button>
                    )}
                  </div>
                )
              })}
              <button
                type="button"
                onClick={() => set({ lots: [...f.lots, { qty: '', cost: '' }] })}
                className="flex min-h-11 items-center justify-center gap-2 rounded-2xl border border-dashed border-line text-sm font-medium text-lavender"
              >
                <Plus size={16} /> {t('savings.form.addPurchase')}
              </button>
              {(() => {
                const filled = f.lots.filter((l) => numIn(l.qty) > 0)
                if (!filled.length)
                  return (
                    <p className="px-1 text-xs text-muted">{t('savings.form.purchasesHint')}</p>
                  )
                if (filled.some((l) => !l.cost.trim()))
                  return (
                    <p className="px-1 text-xs text-expense">{t('savings.form.lotsMissingCost')}</p>
                  )
                const s = summarizeLots(
                  filled.map((l) => ({ qty: formatQty(numIn(l.qty)), cost: numIn(l.cost) || 0 })),
                )
                const nf = (v: number) =>
                  v.toLocaleString(intlLocale(i18n.language), { maximumFractionDigits: 2 })
                return (
                  <p className="px-1 text-sm text-muted">
                    {t('savings.form.lotsSummary', {
                      qty: formatQty(s.qty),
                      symbol: f.symbol.toUpperCase(),
                      cost: nf(s.cost),
                      avg: nf(s.avg),
                    })}
                  </p>
                )
              })()}
            </div>
          )}
          {chips(
            t('savings.form.where'),
            PLATFORMS.crypto,
            f.platform,
            (v) => set({ platform: v }),
            true,
          )}
        </>
      )
    }

    return (
      <>
        {kind === 'deposit' && (
          <>
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              disabled={pdfBusy}
              className="flex min-h-14 items-center gap-3 rounded-2xl border border-dashed border-accent/50 bg-accent/10 px-4 text-left disabled:opacity-60"
            >
              {pdfBusy ? (
                <Loader2 size={20} className="animate-spin text-lavender" />
              ) : (
                <FileText size={20} className="text-lavender" />
              )}
              <span>
                <span className="block font-medium">{t('savings.form.fromPdf')}</span>
                <span className="block text-xs text-muted">{t('savings.form.fromPdfHint')}</span>
              </span>
            </button>
            <input
              ref={fileRef}
              type="file"
              accept="application/pdf,.pdf"
              className="hidden"
              onChange={(e) => void onPdf(e.target.files?.[0])}
            />
            {pdfFound && (
              <p
                className={`rounded-2xl px-3 py-2 text-sm ${pdfFound.length ? 'bg-income/10 text-income' : 'bg-expense/10 text-expense'}`}
              >
                {pdfFound.length
                  ? t('savings.form.pdfFound', {
                      list: pdfFound.map((k) => t(`savings.form.fields.${k as 'rate'}`)).join(', '),
                    })
                  : t('savings.form.pdfNothing')}
              </p>
            )}
          </>
        )}

        <TextField
          label={t('savings.form.name')}
          value={f.name}
          onChange={(e) => set({ name: e.target.value })}
          placeholder={t(`savings.form.namePh.${kind}` as 'savings.form.namePh.deposit')}
          maxLength={40}
        />
        {chips(
          t('savings.form.where'),
          PLATFORMS[kind],
          f.platform,
          (v) => set({ platform: v }),
          true,
        )}
        <div>
          <Label>{t('accounts.currency')}</Label>
          <div className="flex flex-wrap gap-2">
            {CURS[kind].map((c) => (
              <Chip key={c} active={f.currency === c} onClick={() => set({ currency: c })}>
                {c}
              </Chip>
            ))}
          </div>
        </div>

        {kind === 'bond' ? (
          <>
            <TextField
              label={t('savings.form.isin')}
              value={f.isin}
              onChange={(e) => set({ isin: e.target.value })}
              placeholder="UA4000…"
              maxLength={20}
            />
            {multiLot ? (
              <>
                <p className="rounded-2xl bg-surface-2/60 px-3 py-2 text-sm text-muted ring-1 ring-line">
                  {t('savings.form.bondLotsNote', {
                    count: editing?.kind === 'bond' ? editing.lots!.length : 0,
                  })}
                </p>
                {row(
                  <TextField
                    label={t('savings.form.nominal')}
                    inputMode="decimal"
                    value={f.nominal}
                    onChange={(e) => set({ nominal: e.target.value })}
                  />,
                  <TextField
                    label={t('savings.form.couponRate')}
                    inputMode="decimal"
                    value={f.rate}
                    onChange={(e) => set({ rate: e.target.value })}
                    placeholder="16"
                  />,
                )}
                <TextField
                  label={t('savings.form.maturity')}
                  type="date"
                  value={f.maturity}
                  onChange={(e) => set({ maturity: e.target.value })}
                />
              </>
            ) : (
              <>
                {row(
                  <TextField
                    label={t('savings.form.quantityBonds')}
                    inputMode="numeric"
                    value={f.quantity}
                    onChange={(e) => set({ quantity: e.target.value })}
                    placeholder="10"
                  />,
                  <TextField
                    label={t('savings.form.nominal')}
                    inputMode="decimal"
                    value={f.nominal}
                    onChange={(e) => set({ nominal: e.target.value })}
                  />,
                )}
                {row(
                  <TextField
                    label={t('savings.form.price')}
                    inputMode="decimal"
                    value={f.price}
                    onChange={(e) => set({ price: e.target.value })}
                    placeholder={f.nominal}
                  />,
                  <TextField
                    label={t('savings.form.couponRate')}
                    inputMode="decimal"
                    value={f.rate}
                    onChange={(e) => set({ rate: e.target.value })}
                    placeholder="16"
                  />,
                )}
                {row(
                  <TextField
                    label={t('savings.form.purchaseDate')}
                    type="date"
                    value={f.start}
                    onChange={(e) => set({ start: e.target.value })}
                  />,
                  <TextField
                    label={t('savings.form.maturity')}
                    type="date"
                    value={f.maturity}
                    onChange={(e) => set({ maturity: e.target.value })}
                  />,
                )}
              </>
            )}
            <div>
              <Label>{t('savings.form.couponsPerYear')}</Label>
              <Segmented<string>
                ariaLabel={t('savings.form.couponsPerYear')}
                value={f.couponsPerYear}
                onChange={(v) => set({ couponsPerYear: v })}
                size="sm"
                options={[
                  { value: '1', label: t('savings.form.cpy.1') },
                  { value: '2', label: t('savings.form.cpy.2') },
                  { value: '4', label: t('savings.form.cpy.4') },
                  { value: '12', label: t('savings.form.cpy.12') },
                ]}
              />
            </div>
            <TextField
              label={t('savings.form.couponDates')}
              value={f.couponDates}
              onChange={(e) => set({ couponDates: e.target.value })}
              placeholder="01.06.2027, 01.12.2027"
            />
            {couponPreview &&
              (couponPreview.error ? (
                <p className="-mt-3 px-1 text-xs text-expense">
                  {t('savings.form.couponDatesError')}
                </p>
              ) : (
                <p className="-mt-3 px-1 text-xs text-muted">
                  {t('savings.form.couponPreview', { count: couponPreview.dates.length })}{' '}
                  {couponPreview.dates
                    .slice(0, 4)
                    .map((d) => format(d, 'dd.MM.yy'))
                    .join(', ')}
                  {couponPreview.dates.length > 4 ? '…' : ''}
                </p>
              ))}
          </>
        ) : (
          <>
            {row(
              <TextField
                label={t('savings.form.amount')}
                inputMode="decimal"
                value={f.amount}
                onChange={(e) => set({ amount: e.target.value })}
                placeholder="10 000"
              />,
              <TextField
                label={t('savings.form.rate')}
                inputMode="decimal"
                value={f.rate}
                onChange={(e) => set({ rate: e.target.value })}
                placeholder={kind === 'earn' ? '4' : '16'}
              />,
            )}
            <TextField
              label={t('savings.form.start')}
              type="date"
              value={f.start}
              onChange={(e) => set({ start: e.target.value })}
            />
          </>
        )}

        {kind === 'deposit' && (
          <>
            <div>
              <Label>{t('savings.form.term')}</Label>
              <div className="flex flex-wrap items-center gap-2">
                {['3', '6', '12', '24'].map((m) => (
                  <Chip key={m} active={f.termMonths === m} onClick={() => set({ termMonths: m })}>
                    {t('savings.form.months', { count: Number(m) })}
                  </Chip>
                ))}
                <input
                  inputMode="numeric"
                  value={f.termMonths}
                  onChange={(e) => set({ termMonths: e.target.value.replace(/\D/g, '') })}
                  aria-label={t('savings.form.term')}
                  className="tabular h-10 w-16 rounded-full bg-surface-2/80 text-center ring-1 ring-line outline-none focus:ring-2 focus:ring-accent-soft"
                />
              </div>
            </div>
            <div>
              <Label>{t('savings.form.payout')}</Label>
              <Segmented<'monthly' | 'end'>
                ariaLabel={t('savings.form.payout')}
                value={f.payout}
                onChange={(v) => set({ payout: v })}
                size="sm"
                options={[
                  { value: 'monthly', label: t('savings.form.payoutMonthly') },
                  { value: 'end', label: t('savings.form.payoutEnd') },
                ]}
              />
            </div>
            {toggle(
              t('savings.form.capitalization'),
              t('savings.form.capitalizationHint'),
              f.capitalization,
              (v) => set({ capitalization: v }),
            )}
          </>
        )}

        {kind === 'earn' && (
          <>
            <div>
              <Label>{t('savings.form.accrual')}</Label>
              <Segmented<'daily' | 'weekly' | 'monthly'>
                ariaLabel={t('savings.form.accrual')}
                value={f.accrual}
                onChange={(v) => set({ accrual: v })}
                size="sm"
                options={[
                  { value: 'daily', label: t('savings.form.daily') },
                  { value: 'weekly', label: t('savings.form.weekly') },
                  { value: 'monthly', label: t('savings.form.monthly') },
                ]}
              />
            </div>
            {toggle(
              t('savings.form.compounding'),
              t('savings.form.compoundingHint'),
              f.capitalization,
              (v) => set({ capitalization: v }),
            )}
            {toggle(t('savings.form.flexible'), t('savings.form.flexibleHint'), !f.flexible, (v) =>
              set({ flexible: v ? '' : toDateInput(addMonths(Date.now(), 3).getTime()) }),
            )}
            {f.flexible && (
              <TextField
                label={t('savings.form.endDate')}
                type="date"
                value={f.flexible}
                onChange={(e) => set({ flexible: e.target.value })}
              />
            )}
          </>
        )}

        <TextField
          label={t('savings.form.tax')}
          inputMode="decimal"
          value={f.tax}
          onChange={(e) => set({ tax: e.target.value })}
        />
        <p className="-mt-3 px-1 text-xs text-muted">{t(`savings.form.taxHint.${kind}`)}</p>
      </>
    )
  }

  return (
    <Sheet
      open={formOpen}
      onClose={closeForm}
      title={title}
      leading={back}
      onBack={back ? () => setKind(null) : undefined}
    >
      <form
        className="flex flex-col gap-5"
        onSubmit={(e) => {
          e.preventDefault()
          void save()
        }}
      >
        {body()}
        {kind && (
          <PrimaryButton type="submit" disabled={!draft}>
            {t('common.save')}
          </PrimaryButton>
        )}
      </form>
    </Sheet>
  )
}
