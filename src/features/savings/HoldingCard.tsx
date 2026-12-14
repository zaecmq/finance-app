import { differenceInCalendarDays, differenceInCalendarMonths } from 'date-fns'
import { Bitcoin, Coins, Landmark, ScrollText, type LucideIcon } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { intlLocale } from '../../shared/lib/money'
import { usePrefs } from '../../shared/prefs/store'
import { IconBadge } from '../../shared/ui/Field'
import { formatFloat, Ticker } from '../../shared/ui/Ticker'
import type { HoldingWithState } from './hooks'
import { useHoldingSheets } from './store'
import type { HoldingKind } from './types'

export const KIND_META: Record<HoldingKind, { icon: LucideIcon; color: string }> = {
  deposit: { icon: Landmark, color: '#8B5CF6' },
  bond: { icon: ScrollText, color: '#22C55E' },
  earn: { icon: Coins, color: '#06B6D4' },
  crypto: { icon: Bitcoin, color: '#F59E0B' },
}

/** "today", "tomorrow", "in 31 days", "in 3 months" — calendar-based, in the UI language. */
export function relativeDay(ms: number, lang: string): string {
  const rtf = new Intl.RelativeTimeFormat(intlLocale(lang), { numeric: 'auto' })
  const days = differenceInCalendarDays(ms, Date.now())
  if (Math.abs(days) <= 45) return rtf.format(days, 'day')
  return rtf.format(differenceInCalendarMonths(ms, Date.now()), 'month')
}

/** Coin ticker in a round badge (crypto has no fixed icon). */
export function CoinBadge({ symbol, size = 44 }: { symbol: string; size?: number }) {
  return (
    <span
      className="grid shrink-0 place-items-center rounded-2xl bg-[#F59E0B]/20 font-bold text-[#F59E0B]"
      style={{ width: size, height: size, fontSize: size * (symbol.length > 3 ? 0.24 : 0.3) }}
    >
      {symbol.toUpperCase().slice(0, 4)}
    </span>
  )
}

export function HoldingCard({ item, now }: { item: HoldingWithState; now: number }) {
  const { t, i18n } = useTranslation()
  const lang = i18n.language
  const hide = usePrefs((s) => s.hideAmounts)
  const open = useHoldingSheets((s) => s.details)
  const { holding: h, state: s } = item
  const meta = KIND_META[h.kind]
  const cur = h.kind === 'crypto' ? 'USD' : h.currency

  let sub: string
  if (h.kind === 'crypto') {
    sub = s.priceMissing
      ? t('savings.noPrice')
      : `${h.quantity} ${h.symbol.toUpperCase()} · ${formatFloat((s.price ?? 0) * 100, 'USD', lang, 2)}`
  } else if (s.matured) {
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
      {h.kind === 'crypto' ? (
        <CoinBadge symbol={h.symbol} />
      ) : (
        <IconBadge icon={meta.icon} color={meta.color} size={44} />
      )}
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
        {h.kind === 'crypto' && s.pnl !== undefined ? (
          <span className={`tabular block text-xs ${s.pnl >= 0 ? 'text-income' : 'text-expense'}`}>
            {hide
              ? '••'
              : `${formatFloat(s.pnl, 'USD', lang, 2, true)} (${s.pnlPct !== undefined ? `${s.pnlPct >= 0 ? '+' : ''}${(s.pnlPct * 100).toFixed(1)}%` : '—'})`}
          </span>
        ) : s.perSecond > 0 ? (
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
