import { formatDistanceToNow } from 'date-fns'
import { Archive, ArchiveRestore, RefreshCw, Settings2, Trash2, Wallet } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router-dom'
import { db } from '../../shared/db/db'
import { dfLocale } from '../../shared/lib/dates'
import { intlLocale } from '../../shared/lib/money'
import { usePrefs } from '../../shared/prefs/store'
import { ConfirmSheet } from '../../shared/ui/Confirm'
import { IconBadge, PrimaryButton, TextField } from '../../shared/ui/Field'
import { Money } from '../../shared/ui/Money'
import { Sheet } from '../../shared/ui/Sheet'
import { formatFloat } from '../../shared/ui/Ticker'
import { toast } from '../../shared/ui/Toast'
import { useRates } from '../rates/useRates'
import { KIND_META } from '../savings/HoldingCard'
import { valueIn, type HoldingWithState } from '../savings/hooks'
import type { ExchangeHolding } from '../savings/types'
import { bingxErrorText } from './BingxPage'
import { syncBingx, useBingxSync } from './sync'
import { shortAddress, TON_COLOR } from '../ton/api'
import { syncAddressWallet, useWalletSync } from '../wallets/sync'
import { EXCHANGES, isExchangeId } from '../exchanges/meta'
import { exchangeErrorText } from '../exchanges/ExchangePage'
import { syncExchange, useExchangeSync } from '../exchanges/sync'
import { walletErrorLine, walletErrorText, walletMeta } from '../wallets/WalletsPage'
import { syncTon, useTonSync } from '../ton/sync'
import { tonErrorText } from '../ton/TonPage'

const PART_KEYS: Record<string, string> = {
  sopt: 'spot',
  spot: 'spot',
  fund: 'fund',
  stdFutures: 'stdFutures',
  coinMPerp: 'coinMPerp',
  USDTMPerp: 'USDTMPerp',
  copyTrading: 'copyTrading',
  grid: 'grid',
  eran: 'earn',
  earn: 'earn',
  c2c: 'c2c',
  trade: 'trade',
  main: 'main',
  collateral: 'collateral',
}

function Block({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div>
      <p className="mb-1 px-1 text-[13px] font-semibold text-muted">{title}</p>
      <div className="flex flex-col rounded-2xl bg-surface-2/40 ring-1 ring-line">{children}</div>
    </div>
  )
}

function Line({ left, sub, right }: { left: ReactNode; sub?: ReactNode; right: ReactNode }) {
  return (
    <div className="flex items-center gap-3 border-b border-line px-3 py-2 last:border-0">
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm">{left}</span>
        {sub && <span className="block truncate text-xs text-muted">{sub}</span>}
      </span>
      <span className="tabular shrink-0 text-right text-sm font-semibold">{right}</span>
    </div>
  )
}

/**
 * A synced account in Savings: the BingX exchange (total, where the money is, coins, open
 * futures positions) or a TON wallet (coins with their prices and 24 h change).
 */
export function ExchangeDetails({
  item,
  onClose,
}: {
  item: HoldingWithState
  onClose: () => void
}) {
  const { t, i18n } = useTranslation()
  const lang = i18n.language
  const navigate = useNavigate()
  const { displayCurrency } = usePrefs()
  const { rates } = useRates()
  const bingxRunning = useBingxSync((s) => s.running)
  const tonRunning = useTonSync((s) => s.running)
  const walletRunning = useWalletSync((s) => s.running)
  const exRunning = useExchangeSync((s) => s.running)
  const [confirm, setConfirm] = useState(false)
  const [invested, setInvested] = useState<string | null>(null)
  const { holding: h, state: s } = item
  if (h.kind !== 'exchange') return null
  const ton = h.exchange === 'ton'
  /** a wallet read by its address (MetaMask, Tron, Bitcoin, Solana) */
  const addr = h.exchange === 'wallet'
  const wallet = ton || addr
  /** OKX, Binance, WhiteBIT */
  const ex = isExchangeId(h.exchange) ? h.exchange : null
  const running = ton
    ? !!tonRunning[h.id]
    : addr
      ? !!walletRunning[h.id]
      : ex
        ? !!exRunning[ex]
        : bingxRunning

  const usd = (cents: number, signed = false) => (
    <Money>{formatFloat(cents, 'USD', lang, 2, signed)}</Money>
  )
  const inMine = (cents: number) => {
    const v = valueIn(cents, 'USD', displayCurrency, rates)
    return v === null || displayCurrency === 'USD' ? null : (
      <Money>{formatFloat(v, displayCurrency, lang, 0)}</Money>
    )
  }
  const qty = (n: number) => n.toLocaleString(intlLocale(lang), { maximumFractionDigits: 8 })

  const refresh = async () => {
    try {
      if (ton) await syncTon(h)
      else if (addr) await syncAddressWallet(h)
      else if (ex) await syncExchange(ex)
      else await syncBingx()
      toast(wallet ? t('ton.synced') : t('bingx.synced'))
    } catch (e) {
      const text = ton
        ? tonErrorText(t, e)
        : addr
          ? walletErrorText(t, e)
          : ex
            ? exchangeErrorText(t, e)
            : bingxErrorText(t, e)
      toast(text, 'error')
    }
  }
  const pct = (v: number) =>
    `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v).toLocaleString(intlLocale(lang), { maximumFractionDigits: 2 })}%`

  const saveInvested = async () => {
    if (invested === null) return
    const v = Number(invested.replace(/\s/g, '').replace(',', '.'))
    await db.holdings.put({
      ...h,
      invested: invested.trim() && v > 0 ? Math.round(v * 100) : undefined,
    } as ExchangeHolding)
    setInvested(null)
  }

  const go = (path: string) => {
    onClose()
    setTimeout(() => navigate(path), 300)
  }

  return (
    <>
      <Sheet open onClose={onClose} title={h.name}>
        <div className="flex flex-col gap-4">
          <div className="flex items-center gap-3">
            {wallet ? (
              <IconBadge icon={Wallet} color={ton ? TON_COLOR : walletMeta(h).color} size={48} />
            ) : (
              <IconBadge
                icon={KIND_META.exchange.icon}
                color={ex ? EXCHANGES[ex].color : KIND_META.exchange.color}
                size={48}
              />
            )}
            <div className="min-w-0 flex-1">
              <p className="tabular text-3xl font-bold tracking-tight">{usd(s.value)}</p>
              <p className="truncate text-sm text-muted">
                {inMine(s.value) && <>≈ {inMine(s.value)} · </>}
                {wallet && h.address && <>{shortAddress(h.address)} · </>}
                {t('bingx.updated', {
                  ago: formatDistanceToNow(h.syncedAt, { addSuffix: true, locale: dfLocale(lang) }),
                })}
              </p>
            </div>
            <button
              type="button"
              aria-label={t('bingx.refresh')}
              disabled={running}
              onClick={() => void refresh()}
              className="grid size-11 shrink-0 place-items-center rounded-full bg-surface-2/70 ring-1 ring-line disabled:opacity-50"
            >
              <RefreshCw size={18} className={running ? 'animate-spin' : ''} />
            </button>
          </div>

          {h.error && (
            <p className="rounded-2xl bg-expense/10 px-3 py-2 text-sm text-expense">
              {walletErrorLine(t, h.error)}
            </p>
          )}

          {/* invested → P&L */}
          <div className="rounded-2xl bg-surface-2/60 p-3 ring-1 ring-line">
            {invested === null ? (
              <button
                type="button"
                className="flex w-full items-center justify-between gap-3 text-left"
                onClick={() =>
                  setInvested(h.invested ? String(h.invested / 100).replace('.', ',') : '')
                }
              >
                <span>
                  <span className="block text-xs text-muted">{t('bingx.invested')}</span>
                  <span className="block font-semibold">
                    {h.invested ? usd(h.invested) : t('bingx.investedSet')}
                  </span>
                </span>
                {s.pnl !== undefined && (
                  <span
                    className={`tabular text-right font-semibold ${s.pnl >= 0 ? 'text-income' : 'text-expense'}`}
                  >
                    {usd(s.pnl, true)}
                    <span className="block text-xs">{((s.pnlPct ?? 0) * 100).toFixed(1)}%</span>
                  </span>
                )}
              </button>
            ) : (
              <form
                className="flex items-end gap-2"
                onSubmit={(e) => {
                  e.preventDefault()
                  void saveInvested()
                }}
              >
                <div className="flex-1">
                  <TextField
                    label={t('bingx.investedLabel')}
                    inputMode="decimal"
                    value={invested}
                    autoFocus
                    onChange={(e) => setInvested(e.target.value)}
                    placeholder="1000"
                  />
                </div>
                <PrimaryButton type="submit">{t('common.save')}</PrimaryButton>
              </form>
            )}
          </div>

          {h.parts.length > 0 && (
            <Block title={addr ? t('wallets.networks') : t('bingx.parts')}>
              {h.parts.map((p) => (
                <Line
                  key={p.type}
                  left={
                    PART_KEYS[p.type]
                      ? t(`bingx.part.${PART_KEYS[p.type]}` as 'bingx.part.spot')
                      : p.type
                  }
                  right={usd(Math.round(p.usd * 100))}
                />
              ))}
            </Block>
          )}

          {h.positions.length > 0 && (
            <Block title={t('bingx.openPositions')}>
              {h.positions.map((p, i) => (
                <Line
                  key={`${p.symbol}-${p.side}-${i}`}
                  left={
                    <>
                      <span
                        className={`mr-1.5 rounded-md px-1.5 py-0.5 text-[11px] font-bold ${
                          p.side === 'SHORT'
                            ? 'bg-expense/15 text-expense'
                            : 'bg-income/15 text-income'
                        }`}
                      >
                        {p.side === 'SHORT' ? 'S' : 'L'} {p.leverage}x
                      </span>
                      {p.symbol}
                    </>
                  }
                  sub={
                    <Money>
                      {t('bingx.entry', {
                        qty: qty(p.qty),
                        price: qty(p.entry),
                      })}
                      {p.liq ? ` · ${t('bingx.liq', { price: qty(p.liq) })}` : ''}
                    </Money>
                  }
                  right={
                    <span className={p.pnl >= 0 ? 'text-income' : 'text-expense'}>
                      {usd(Math.round(p.pnl * 100), true)}
                    </span>
                  }
                />
              ))}
            </Block>
          )}

          {h.assets.length > 0 && (
            <Block title={wallet ? t('ton.coins') : t('bingx.assets')}>
              {h.assets.slice(0, 30).map((a) => (
                <Line
                  key={`${a.where}-${a.net ?? ''}-${a.asset}`}
                  left={a.asset}
                  sub={
                    <Money>
                      {qty(a.qty)}
                      {a.net && h.parts.length > 1 ? ` · ${a.net}` : ''}
                      {a.where === 'wallet'
                        ? a.price
                          ? ` · $${qty(a.price)}`
                          : ''
                        : ` · ${t(`bingx.part.${PART_KEYS[a.where] ?? 'spot'}` as 'bingx.part.spot')}`}
                    </Money>
                  }
                  right={
                    <>
                      {a.usd === null ? '—' : usd(Math.round(a.usd * 100))}
                      {a.change24h !== undefined && (
                        <span
                          className={`block text-xs font-normal ${a.change24h >= 0 ? 'text-income' : 'text-expense'}`}
                        >
                          {pct(a.change24h)}
                        </span>
                      )}
                    </>
                  }
                />
              ))}
            </Block>
          )}

          <div className="grid grid-cols-3 gap-2">
            <PrimaryButton
              tone="ghost"
              onClick={() =>
                go(ton ? '/ton' : addr ? '/wallets' : ex ? `/exchange/${ex}` : '/bingx')
              }
            >
              <Settings2 size={16} />
              <span className="text-sm">{t('bingx.settings')}</span>
            </PrimaryButton>
            <PrimaryButton
              tone="ghost"
              onClick={async () => {
                await db.holdings.update(h.id, { archived: !h.archived })
                onClose()
              }}
            >
              {h.archived ? <ArchiveRestore size={16} /> : <Archive size={16} />}
              <span className="text-sm">
                {h.archived ? t('accounts.unarchive') : t('accounts.archive')}
              </span>
            </PrimaryButton>
            <PrimaryButton tone="danger" onClick={() => setConfirm(true)}>
              <Trash2 size={16} />
              <span className="text-sm">{t('common.delete')}</span>
            </PrimaryButton>
          </div>
          <p className="px-1 text-xs text-muted">
            {wallet ? t('ton.detailsHint') : t('bingx.detailsHint')}
          </p>
        </div>
      </Sheet>
      <ConfirmSheet
        open={confirm}
        title={t('savings.deleteTitle')}
        confirmLabel={t('common.delete')}
        danger
        onConfirm={async () => {
          await db.holdings.update(h.id, { deletedAt: Date.now() })
          setConfirm(false)
          onClose()
        }}
        onClose={() => setConfirm(false)}
      >
        {wallet ? t('ton.deleteText') : t('bingx.deleteText')}
      </ConfirmSheet>
    </>
  )
}
