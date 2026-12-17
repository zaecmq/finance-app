import { useLiveQuery } from 'dexie-react-hooks'
import { Loader2, Plus, Search, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router-dom'
import { db } from '../../shared/db/db'
import { useSetting } from '../../shared/db/settings'
import { Chip, Label, PrimaryButton, TextField } from '../../shared/ui/Field'
import { Segmented } from '../../shared/ui/Segmented'
import { Sheet } from '../../shared/ui/Sheet'
import { toast } from '../../shared/ui/Toast'
import { formatQty, summarizeLots } from './calc'
import { CoinBadge } from './HoldingCard'
import { useCryptoPrices } from './hooks'
import { addOrStack } from './stack'
import { searchBingx, searchFinnhub, type StockHit } from './stockPrices'
import { useHoldingSheets } from './store'
import { stockKey, type CryptoHolding, type HoldingDraft, type StockSource } from './types'

const PLATFORMS = ['BingX', 'Freedom24', 'Interactive Brokers', 'eToro', 'Trading 212']
const numIn = (s: string) => Number(s.replace(/\s/g, '').replace(',', '.'))
const str = (n: number) => String(Math.round(n * 100) / 100).replace('.', ',')

/** Add / edit a share or ETF: where the price comes from, the ticker, purchases. */
export function StockForm() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const { stockOpen, stockEditId, closeStock } = useHoldingSheets()
  const editing = useLiveQuery(
    () => (stockEditId ? db.holdings.get(stockEditId) : undefined),
    [stockEditId],
  ) as CryptoHolding | undefined
  const secrets = useSetting('secrets')
  const proxy = useSetting('bingx.proxy')
  const [source, setSource] = useState<StockSource>('finnhub')
  const [symbol, setSymbol] = useState('')
  const [name, setName] = useState('')
  const [platform, setPlatform] = useState('')
  const [manualPrice, setManualPrice] = useState('')
  const [lots, setLots] = useState<{ qty: string; cost: string }[]>([{ qty: '', cost: '' }])
  const [query, setQuery] = useState('')
  const [hits, setHits] = useState<StockHit[]>([])
  const [searching, setSearching] = useState(false)

  const ready = source === 'manual' || (source === 'finnhub' ? !!secrets['finnhub.key'] : !!proxy)
  const key = symbol ? stockKey(source, symbol) : ''
  const { prices } = useCryptoPrices(key && source !== 'manual' ? [key] : [])
  const live = key ? prices?.[key] : undefined

  useEffect(() => {
    if (!stockOpen) return
    setQuery('')
    setHits([])
    if (stockEditId) {
      if (!editing) return
      const [, src] = editing.coinId.split(':')
      setSource((src as StockSource) || 'manual')
      setSymbol(editing.symbol)
      setName(editing.name)
      setPlatform(editing.platform)
      setManualPrice(editing.manualPrice ? str(editing.manualPrice) : '')
      setLots(
        (editing.lots?.length
          ? editing.lots
          : [{ qty: editing.quantity, cost: Number(editing.quantity) * editing.avgPrice }]
        ).map((l) => ({ qty: l.qty, cost: l.cost ? str(l.cost) : '' })),
      )
      return
    }
    setSource(secrets['finnhub.key'] ? 'finnhub' : proxy ? 'bingx' : 'manual')
    setSymbol('')
    setName('')
    setPlatform(proxy ? 'BingX' : '')
    setManualPrice('')
    setLots([{ qty: '', cost: '' }])
    // eslint-disable-next-line react-hooks/exhaustive-deps -- reset on open / when the record loads
  }, [stockOpen, stockEditId, editing?.id])

  // ticker search (debounced)
  useEffect(() => {
    if (source === 'manual' || !ready || query.trim().length < 1) return
    const id = setTimeout(async () => {
      setSearching(true)
      try {
        setHits(source === 'finnhub' ? await searchFinnhub(query) : await searchBingx(query))
      } catch {
        toast(t('savings.form.searchFailed'), 'error')
      } finally {
        setSearching(false)
      }
    }, 450)
    return () => clearTimeout(id)
  }, [query, source, ready, t])

  const filled = lots.filter((l) => numIn(l.qty) > 0)
  const sum = summarizeLots(
    filled.map((l) => ({ qty: formatQty(numIn(l.qty)), cost: numIn(l.cost) })),
  )
  const sym = symbol.trim().toUpperCase()
  const valid =
    !!sym &&
    sum.qty > 0 &&
    filled.every((l) => l.cost.trim() !== '' && numIn(l.cost) >= 0) &&
    (source !== 'manual' || numIn(manualPrice) > 0)

  const save = async () => {
    if (!valid) return
    const draft: HoldingDraft = {
      kind: 'crypto',
      market: 'stock',
      name: name.trim() || sym.replace(/-USDT$/, ''),
      platform: platform.trim(),
      currency: 'USD',
      note: editing?.note ?? '',
      order: editing?.order ?? Date.now(),
      archived: editing?.archived ?? false,
      coinId: stockKey(source, sym),
      symbol: sym,
      quantity: formatQty(sum.qty),
      avgPrice: sum.avg,
      lots: filled.map((l) => ({ qty: formatQty(numIn(l.qty)), cost: numIn(l.cost) })),
      ...(source === 'manual' ? { manualPrice: numIn(manualPrice) } : {}),
    }
    if (editing) {
      await db.holdings.put({ ...editing, ...draft } as CryptoHolding)
      toast(t('common.saved'))
    } else {
      const r = await addOrStack(db, draft)
      toast(r.stackedInto ? t('savings.stackedInto', { name: r.stackedInto }) : t('common.saved'))
    }
    closeStock()
  }

  return (
    <Sheet
      open={stockOpen}
      onClose={closeStock}
      title={editing ? t('savings.form.edit') : t('stocks.new')}
    >
      <form
        className="flex flex-col gap-5"
        onSubmit={(e) => {
          e.preventDefault()
          void save()
        }}
      >
        <div>
          <Label>{t('stocks.source')}</Label>
          <Segmented<StockSource>
            ariaLabel={t('stocks.source')}
            size="sm"
            value={source}
            onChange={(v) => {
              setSource(v)
              setHits([])
              if (!editing) setSymbol('')
            }}
            options={[
              { value: 'finnhub', label: t('stocks.src.finnhub') },
              { value: 'bingx', label: 'BingX' },
              { value: 'manual', label: t('stocks.src.manual') },
            ]}
          />
          <p className="mt-1.5 px-1 text-xs text-muted">{t(`stocks.srcHint.${source}`)}</p>
        </div>

        {!ready && (
          <div className="flex flex-col gap-2 rounded-2xl bg-surface-2/60 p-3 text-sm ring-1 ring-line">
            <p>{source === 'finnhub' ? t('stocks.needFinnhub') : t('stocks.needBingx')}</p>
            <PrimaryButton
              tone="ghost"
              onClick={() => {
                closeStock()
                setTimeout(() => navigate(source === 'finnhub' ? '/exchanges' : '/bingx'), 300)
              }}
            >
              {t('stocks.setup')}
            </PrimaryButton>
          </div>
        )}

        {symbol && source !== 'manual' ? (
          <div className="flex items-center gap-3 rounded-2xl bg-surface-2/60 p-3 ring-1 ring-line">
            <CoinBadge symbol={symbol} size={40} stock />
            <div className="min-w-0 flex-1">
              <p className="truncate font-semibold">{name || symbol}</p>
              <p className="text-sm text-muted">
                {symbol}
                {live !== undefined && ` · $${live.toFixed(2)}`}
              </p>
            </div>
            <button
              type="button"
              className="text-sm font-medium text-lavender"
              onClick={() => {
                setSymbol('')
                setName('')
              }}
            >
              {t('savings.form.change')}
            </button>
          </div>
        ) : source === 'manual' ? (
          <div className="grid grid-cols-2 gap-2">
            <TextField
              label={t('stocks.ticker')}
              value={symbol}
              onChange={(e) => setSymbol(e.target.value.toUpperCase())}
              placeholder="AAPL"
              autoCapitalize="characters"
            />
            <TextField
              label={t('stocks.priceNow')}
              inputMode="decimal"
              value={manualPrice}
              onChange={(e) => setManualPrice(e.target.value)}
              placeholder="190"
            />
          </div>
        ) : (
          ready && (
            <div>
              <Label>{t('stocks.find')}</Label>
              <label className="flex min-h-12 items-center gap-2 rounded-2xl bg-surface-2/80 px-3 ring-1 ring-line focus-within:ring-2 focus-within:ring-accent-soft">
                {searching ? (
                  <Loader2 size={18} className="animate-spin text-muted" />
                ) : (
                  <Search size={18} className="text-muted" />
                )}
                <input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder={source === 'bingx' ? 'AAPL, TSLA, NVDA…' : 'Apple, AAPL, SPY…'}
                  className="min-w-0 flex-1 bg-transparent text-[15px] outline-none"
                  autoFocus
                />
              </label>
              {hits.length > 0 && (
                <div className="mt-2 flex flex-col overflow-hidden rounded-2xl ring-1 ring-line">
                  {hits.map((h) => (
                    <button
                      key={h.symbol}
                      type="button"
                      onClick={() => {
                        setSymbol(h.symbol)
                        setName(source === 'finnhub' ? h.name : h.name)
                        setHits([])
                        setQuery('')
                      }}
                      className="flex items-center gap-3 border-b border-line bg-surface-2/50 px-3 py-2.5 text-left last:border-0 hover:bg-surface-2"
                    >
                      <CoinBadge symbol={h.symbol} size={32} stock />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-semibold">{h.symbol}</span>
                        <span className="block truncate text-xs text-muted">{h.name}</span>
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )
        )}

        <div>
          <Label>{t('stocks.purchases')}</Label>
          <div className="flex flex-col gap-2">
            {lots.map((l, i) => (
              <div key={i} className="flex items-end gap-2">
                <TextField
                  label={i === 0 ? t('stocks.qty') : undefined}
                  inputMode="decimal"
                  value={l.qty}
                  onChange={(e) =>
                    setLots((x) => x.map((y, j) => (j === i ? { ...y, qty: e.target.value } : y)))
                  }
                  placeholder="5"
                />
                <TextField
                  label={i === 0 ? t('stocks.paid') : undefined}
                  inputMode="decimal"
                  value={l.cost}
                  onChange={(e) =>
                    setLots((x) => x.map((y, j) => (j === i ? { ...y, cost: e.target.value } : y)))
                  }
                  placeholder="950"
                />
                {lots.length > 1 && (
                  <button
                    type="button"
                    aria-label={t('common.delete')}
                    onClick={() => setLots((x) => x.filter((_, j) => j !== i))}
                    className="grid size-12 shrink-0 place-items-center rounded-full text-muted hover:bg-surface-2"
                  >
                    <X size={18} />
                  </button>
                )}
              </div>
            ))}
            <button
              type="button"
              onClick={() => setLots((x) => [...x, { qty: '', cost: '' }])}
              className="flex min-h-10 items-center gap-1.5 self-start text-sm font-medium text-lavender"
            >
              <Plus size={16} />
              {t('stocks.addPurchase')}
            </button>
            {sum.qty > 0 && (
              <p className="px-1 text-xs text-muted">
                {t('stocks.avg', { qty: formatQty(sum.qty), avg: sum.avg.toFixed(2) })}
              </p>
            )}
          </div>
        </div>

        <div>
          <Label>{t('savings.form.where')}</Label>
          <div className="flex flex-wrap gap-2">
            {PLATFORMS.map((p) => (
              <Chip key={p} active={platform === p} onClick={() => setPlatform(p)}>
                {p}
              </Chip>
            ))}
          </div>
        </div>

        <TextField
          label={t('stocks.name')}
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder={sym.replace(/-USDT$/, '') || 'Apple'}
          maxLength={40}
        />

        <PrimaryButton type="submit" disabled={!valid}>
          {t('common.save')}
        </PrimaryButton>
      </form>
    </Sheet>
  )
}
