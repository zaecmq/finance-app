import { TrendingDown, TrendingUp } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { usePrefs } from '../../shared/prefs/store'
import { GlassCard } from '../../shared/ui/GlassCard'
import type { Forecast } from './calc'
import { money } from './chartKit'
import { Money, maskText } from '../../shared/ui/Money'

/** "Скільки буде на кінець місяця" with the breakdown of how it is counted. */
export function ForecastCard({ f }: { f: Forecast }) {
  const { t, i18n } = useTranslation()
  const lang = i18n.language
  const hide = usePrefs((s) => s.hideAmounts)
  const fmt = (v: number) => money(v, lang)
  const m = (...a: Parameters<typeof fmt>) => <Money>{fmt(...a)}</Money>
  const ms = (...a: Parameters<typeof fmt>) => maskText(hide, fmt(...a))
  const down = f.result < f.now
  const rows: { label: string; value: number; sign: '+' | '−' | '' }[] = [
    { label: t('analytics.forecast.now'), value: f.now, sign: '' },
    ...(f.regular
      ? [{ label: t('analytics.forecast.regular'), value: f.regular, sign: '−' as const }]
      : []),
    ...(f.loans
      ? [{ label: t('analytics.forecast.loans'), value: f.loans, sign: '−' as const }]
      : []),
    {
      label: t('analytics.forecast.everyday', { perDay: ms(f.perDay), days: f.daysLeft }),
      value: f.everyday,
      sign: '−',
    },
    ...(f.income
      ? [{ label: t('analytics.forecast.income'), value: f.income, sign: '+' as const }]
      : []),
  ]
  return (
    <GlassCard strong className="flex flex-col gap-3">
      <div>
        <p className="text-sm text-muted">{t('analytics.forecast.title')}</p>
        <p className={`text-4xl font-bold tracking-tight ${f.result < 0 ? 'text-expense' : ''}`}>
          {m(f.result)}
        </p>
        <p
          className={`mt-1 flex items-center gap-1.5 text-sm ${down ? 'text-muted' : 'text-income'}`}
        >
          {down ? <TrendingDown size={16} aria-hidden /> : <TrendingUp size={16} aria-hidden />}
          {f.result < 0 ? t('analytics.forecast.negative') : t('analytics.forecast.hint')}
        </p>
      </div>
      <div className="flex flex-col gap-1.5 border-t border-line pt-3 text-sm">
        {rows.map((r) => (
          <div key={r.label} className="flex items-baseline gap-3">
            <span className="min-w-0 flex-1 text-muted">{r.label}</span>
            <span className="tabular font-medium">
              {r.sign && `${r.sign} `}
              {m(r.value)}
            </span>
          </div>
        ))}
      </div>
    </GlassCard>
  )
}
