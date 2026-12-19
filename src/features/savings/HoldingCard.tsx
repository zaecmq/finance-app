import { differenceInCalendarDays, differenceInCalendarMonths } from 'date-fns'
import {
  Bitcoin,
  CandlestickChart,
  Coins,
  Landmark,
  LineChart,
  ScrollText,
  type LucideIcon,
  Wallet,
} from 'lucide-react'
import { walletMeta } from '../wallets/WalletsPage'
import { EXCHANGES, isExchangeId } from '../exchanges/meta'
import { TON_COLOR } from '../ton/api'
import { useTranslation } from 'react-i18next'
import { intlLocale } from '../../shared/lib/money'
import { useRates } from '../rates/useRates'
import { valueIn, type HoldingWithState } from './hooks'
import { usePrefs } from '../../shared/prefs/store'
import { IconBadge } from '../../shared/ui/Field'
import { formatFloat, Ticker } from '../../shared/ui/Ticker'
import { useHoldingSheets } from './store'
import { isStock, isWalletHolding, type HoldingKind } from './types'
import { Money } from '../../shared/ui/Money'

export const KIND_META: Record<HoldingKind, { icon: LucideIcon; color: string }> = {
  deposit: { icon: Landmark, color: '#8B5CF6' },
  bond: { icon: ScrollText, color: '#22C55E' },
  earn: { icon: Coins, color: '#06B6D4' },
  crypto: { icon: Bitcoin, color: '#F59E0B' },
  exchange: { icon: CandlestickChart, color: '#2DD4BF' },
}

/** shares / ETFs look like coins but in blue */
export const STOCK_META = { icon: LineChart, color: '#60A5FA' }

/** "today", "tomorrow", "in 31 days", "in 3 months" — calendar-based, in the UI language. */
export function relativeDay(ms: number, lang: string): string {
  const rtf = new Intl.RelativeTimeFormat(intlLocale(lang), { numeric: 'auto' })
  const days = differenceInCalendarDays(ms, Date.now())
  if (Math.abs(days) <= 45) return rtf.format(days, 'day')
  return rtf.format(differenceInCalendarMonths(ms, Date.now()), 'month')
}

/** Coin ticker in a round badge (crypto has no fixed icon). */
export function CoinBadge({
  symbol,
  size = 44,
  stock = false,
}: {
  symbol: string
  size?: number
  stock?: boolean
}) {
  const label = symbol
    .toUpperCase()
    .replace(/-USDT$/, '')
    .slice(0, 4)
  const color = stock ? STOCK_META.color : '#F59E0B'
  return (
    <span
      className="grid shrink-0 place-items-center rounded-2xl font-bold"
      style={{
        width: size,
        height: size,
        fontSize: size * (label.length > 3 ? 0.24 : 0.3),
        color,
        background: `${color}33`,
      }}
    >
      {label}
    </span>
  )
}

/** "BTC" for coins, "AAPL" for shares ("AAPLX-USDT" → "AAPLX") */
export const unitOf = (symbol: string) => symbol.toUpperCase().replace(/-USDT$/, '')

/** Tonkeeper-style row: name + coin price (24 h change) on the left, coins held + their worth on the right. */
function CryptoRow({ item }: { item: HoldingWithState }) {
  const { t, i18n } = useTranslation()
  const lang = i18n.language
  const { displayCurrency } = usePrefs()
  const open = useHoldingSheets((s) => s.details)
  const { rates } = useRates()
  const { holding: h, state: s } = item
  if (h.kind !== 'crypto') return null

  // show money in the currency chosen at the top (falls back to $ until rates load)
  // big amounts without kopecks/cents read easier (3 839 160 ₴, not 3 839 160,00 ₴)
  const conv = (usdCents: number) => {
    const v = valueIn(usdCents, 'USD', displayCurrency, rates)
    const [amount, cur] = v === null ? [usdCents, 'USD'] : [v, displayCurrency]
    return formatFloat(amount, cur, lang, Math.abs(amount) >= 100_000 ? 0 : 2)
  }
  const qty = (s.qty ?? Number(h.quantity)).toLocaleString(intlLocale(lang), {
    maximumFractionDigits: 8,
  })
  const change = s.change24h

  return (
    <button
      type="button"
      onClick={() => open(h.id)}
      className={`glass flex w-full items-center gap-3 rounded-3xl p-3.5 text-left ${h.archived ? 'opacity-60' : ''}`}
    >
      <CoinBadge symbol={h.symbol} stock={isStock(h)} />
      <span className="min-w-0 flex-1">
        <span className="block truncate font-semibold">{h.name}</span>
        <span className="tabular block truncate text-sm text-muted">
          {s.priceMissing ? (
            t('savings.noPrice')
          ) : (
            <>
              {conv((s.price ?? 0) * 100)}
              {change !== undefined && (
                <span className={change >= 0 ? 'text-income' : 'text-expense'}>
                  {' '}
                  {change >= 0 ? '+' : ''}
                  {change.toLocaleString(intlLocale(lang), { maximumFractionDigits: 2 })}%
                </span>
              )}
            </>
          )}
        </span>
      </span>
      <span className="shrink-0 text-right">
        <Money className="tabular block font-semibold">{`${qty} ${unitOf(h.symbol)}`}</Money>
        <Money className="tabular block text-sm text-muted">{conv(s.value)}</Money>
      </span>
    </button>
  )
}

/** a synced exchange account: total, P&L (if "invested" is set), when it was updated */
function ExchangeRow({ item }: { item: HoldingWithState }) {
  const { t, i18n } = useTranslation()
  const lang = i18n.language
  const { displayCurrency } = usePrefs()
  const open = useHoldingSheets((s) => s.details)
  const { rates } = useRates()
  const { holding: h, state: s } = item
  if (h.kind !== 'exchange') return null
  const conv = (usdCents: number, signed = false) => {
    const v = valueIn(usdCents, 'USD', displayCurrency, rates)
    const [amount, cur] = v === null ? [usdCents, 'USD'] : [v, displayCurrency]
    return formatFloat(amount, cur, lang, Math.abs(amount) >= 100_000 ? 0 : 2, signed)
  }
  const pos = h.positions.length
  return (
    <button
      type="button"
      onClick={() => open(h.id)}
      className={`glass flex w-full items-center gap-3 rounded-3xl p-3.5 text-left ${h.archived ? 'opacity-60' : ''}`}
    >
      {h.exchange === 'ton' ? (
        <IconBadge icon={Wallet} color={TON_COLOR} size={44} />
      ) : h.exchange === 'wallet' ? (
        <IconBadge icon={Wallet} color={walletMeta(h).color} size={44} />
      ) : (
        <IconBadge
          icon={KIND_META.exchange.icon}
          color={isExchangeId(h.exchange) ? EXCHANGES[h.exchange].color : KIND_META.exchange.color}
          size={44}
        />
      )}
      <span className="min-w-0 flex-1">
        <span className="block truncate font-semibold">{h.name}</span>
        <span className={`block truncate text-sm ${h.error ? 'text-expense' : 'text-muted'}`}>
          {h.error && !h.error.startsWith('partial: ')
            ? isWalletHolding(h)
              ? t('ton.syncFailedShort')
              : t('bingx.syncFailedShort')
            : pos
              ? t('bingx.positions', { count: pos })
              : t('bingx.coins', { count: h.assets.length })}
        </span>
      </span>
      <span className="shrink-0 text-right">
        <Money className="tabular block font-semibold">{conv(s.value)}</Money>
        {s.pnl !== undefined && (
          <Money className={`tabular block text-sm ${s.pnl >= 0 ? 'text-income' : 'text-expense'}`}>
            {conv(s.pnl, true)}
          </Money>
        )}
      </span>
    </button>
  )
}

export function HoldingCard({ item, now }: { item: HoldingWithState; now: number }) {
  if (item.holding.kind === 'crypto') return <CryptoRow item={item} />
  if (item.holding.kind === 'exchange') return <ExchangeRow item={item} />
  return <PlainCard item={item} now={now} />
}

function PlainCard({ item, now }: { item: HoldingWithState; now: number }) {
  const { t, i18n } = useTranslation()
  const lang = i18n.language
  const hide = usePrefs((s) => s.hideAmounts)
  const open = useHoldingSheets((s) => s.details)
  const { holding: h, state: s } = item
  const meta = KIND_META[h.kind]
  const cur = h.currency

  let sub: string
  if (s.matured) {
    sub = t('savings.matured')
  } else if (s.next) {
    sub = `${t(`savings.event.${s.next.kind}`)} ${hide ? '' : formatFloat(s.next.amount, cur, lang, 2, s.next.kind !== 'principal' && s.next.kind !== 'redemption')} · ${relativeDay(s.next.date, lang)}`
  } else sub = h.platform

  return (
    <button
      type="button"
      onClick={() => open(h.id)}
      className={`glass flex w-full items-center gap-3 rounded-3xl p-3.5 text-left ${h.archived ? 'opacity-60' : ''}`}
    >
      <IconBadge icon={meta.icon} color={meta.color} size={44} />
      <span className="min-w-0 flex-1">
        <span className="block truncate font-semibold">{h.name}</span>
        <span className="block truncate text-sm text-muted">{sub}</span>
      </span>
      <span className="shrink-0 text-right">
        <Ticker
          base={s.value}
          perSecond={s.perSecond}
          at={now}
          currency={cur}
          lang={lang}
          hidden={hide}
          className="block font-semibold"
        />
        {s.perSecond > 0 ? (
          <Ticker
            base={s.accrued}
            perSecond={s.perSecond}
            at={now}
            currency={cur}
            lang={lang}
            digits={4}
            signed
            hidden={hide}
            className="block text-xs text-income"
          />
        ) : null}
      </span>
    </button>
  )
}
