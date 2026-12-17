import { WifiOff } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useSearchParams } from 'react-router-dom'
import { usePrefs } from '../../shared/prefs/store'
import { Chip } from '../../shared/ui/Field'
import { Page } from '../../shared/ui/Page'
import { useHoldings } from '../savings/hooks'
import { PRESETS, tvSymbolFor } from './symbols'

const SCRIPT = 'https://s3.tradingview.com/external-embedding/embed-widget-advanced-chart.js'

/**
 * Charts of currency pairs, crypto, shares — TradingView's free widget (needs internet).
 * The widget has its own symbol search, timeframes and indicators.
 */
export function MarketsPage() {
  const { t } = useTranslation()
  const [params, setParams] = useSearchParams()
  const theme = usePrefs((s) => s.theme)
  const holdings = useHoldings()
  const box = useRef<HTMLDivElement>(null)
  const [online, setOnline] = useState(navigator.onLine)
  const symbol = params.get('s') || PRESETS[0].symbol

  useEffect(() => {
    const on = () => setOnline(navigator.onLine)
    window.addEventListener('online', on)
    window.addEventListener('offline', on)
    return () => {
      window.removeEventListener('online', on)
      window.removeEventListener('offline', on)
    }
  }, [])

  // my coins and shares first
  const mine = useMemo(() => {
    const seen = new Set<string>()
    const out: { label: string; symbol: string }[] = []
    for (const h of holdings) {
      if (h.kind !== 'crypto' || h.archived) continue
      const s = tvSymbolFor(h)
      if (!s || seen.has(s)) continue
      seen.add(s)
      out.push({ label: h.symbol.toUpperCase().replace(/-USDT$/, ''), symbol: s })
    }
    return out
  }, [holdings])

  // the widget needs a fixed pixel height (a calc()/min-height box leaves it at 150 px)
  const [height, setHeight] = useState(420)
  useEffect(() => {
    const fit = () => {
      const top = box.current?.getBoundingClientRect().top ?? 200
      const bottom = window.innerWidth < 1024 ? 130 : 60
      setHeight(Math.max(360, Math.round(window.innerHeight - top - window.scrollY - bottom)))
    }
    fit()
    window.addEventListener('resize', fit)
    return () => window.removeEventListener('resize', fit)
  }, [online, mine.length])

  useEffect(() => {
    const el = box.current
    if (!el || !online) return
    const resolved =
      theme === 'system'
        ? window.matchMedia('(prefers-color-scheme: light)').matches
          ? 'light'
          : 'dark'
        : theme
    el.innerHTML = ''
    const widget = document.createElement('div')
    widget.className = 'tradingview-widget-container__widget'
    widget.style.height = '100%'
    widget.style.width = '100%'
    const script = document.createElement('script')
    script.src = SCRIPT
    script.async = true
    script.type = 'text/javascript'
    script.innerHTML = JSON.stringify({
      autosize: true,
      symbol,
      // hryvnia pairs have few hourly trades — daily candles read better
      interval: symbol.startsWith('FX_IDC:') ? 'D' : '60',
      timezone: 'Europe/Kyiv',
      theme: resolved,
      style: '1',
      locale: 'en',
      allow_symbol_change: true,
      hide_side_toolbar: true,
      calendar: false,
      backgroundColor: resolved === 'dark' ? 'rgba(14, 11, 26, 1)' : 'rgba(246, 244, 251, 1)',
      gridColor: resolved === 'dark' ? 'rgba(255, 255, 255, 0.05)' : 'rgba(0, 0, 0, 0.05)',
      support_host: 'https://www.tradingview.com',
    })
    el.append(widget, script)
    return () => {
      el.innerHTML = ''
    }
  }, [symbol, theme, online])

  const pick = (s: string) => setParams({ s }, { replace: true })

  return (
    <Page title={t('markets.title')} back="/exchanges">
      <div className="flex flex-col gap-3">
        {mine.length > 0 && (
          <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:px-0">
            <span className="shrink-0 self-center text-xs font-semibold text-muted">
              {t('markets.mine')}
            </span>
            {mine.map((p) => (
              <Chip key={p.symbol} active={symbol === p.symbol} onClick={() => pick(p.symbol)}>
                {p.label}
              </Chip>
            ))}
          </div>
        )}
        <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:px-0">
          {PRESETS.map((p) => (
            <Chip key={p.symbol} active={symbol === p.symbol} onClick={() => pick(p.symbol)}>
              {p.label}
            </Chip>
          ))}
        </div>
        {online ? (
          // TradingView sets its container to height: 100%, so the fixed height lives one level up
          <div className="-mx-4 overflow-hidden sm:mx-0 sm:rounded-3xl" style={{ height }}>
            <div ref={box} className="tradingview-widget-container h-full w-full" />
          </div>
        ) : (
          <div className="glass flex flex-col items-center gap-2 rounded-3xl p-8 text-center text-muted">
            <WifiOff size={28} aria-hidden />
            {t('markets.offline')}
          </div>
        )}
        <p className="px-1 text-xs text-muted">{t('markets.hint')}</p>
      </div>
    </Page>
  )
}
