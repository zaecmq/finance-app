import type { ReactNode } from 'react'
import { formatMoney } from '../../shared/lib/money'

/** Shared look for all charts: recessive axes, hairline grid, text in text colours. */
export const axisProps = {
  stroke: 'var(--chart-grid)',
  tick: { fill: 'var(--muted)', fontSize: 12 },
  tickLine: false,
  axisLine: false,
} as const

export const gridProps = {
  stroke: 'var(--chart-grid)',
  strokeDasharray: undefined,
  vertical: false,
} as const

/** Short axis / calendar numbers in major units: 950 · 12,5к · 1,2М (fits a narrow axis). */
export function compactMoney(minor: number, lang: string): string {
  const v = minor / 100
  const abs = Math.abs(v)
  const k = lang === 'en' ? ['k', 'M'] : ['к', 'М']
  const fmt = (x: number) =>
    x.toLocaleString(lang, { maximumFractionDigits: Math.abs(x) < 10 ? 1 : 0 })
  if (abs >= 1e6) return `${fmt(v / 1e6)}${k[1]}`
  if (abs >= 1e3) return `${fmt(v / 1e3)}${k[0]}`
  return fmt(v)
}

export function money(minor: number, lang: string, currency = 'UAH') {
  return formatMoney(minor, currency, { lang, compactZeroFraction: true })
}

/** Glass tooltip box used by every chart. */
export function TipBox({ title, children }: { title: ReactNode; children: ReactNode }) {
  return (
    <div className="glass-strong min-w-40 rounded-2xl px-3 py-2 text-sm shadow-lg">
      <p className="mb-1 font-semibold">{title}</p>
      <div className="flex flex-col gap-0.5">{children}</div>
    </div>
  )
}

/** One row in a tooltip / legend: colour key + name + value (text never wears the data colour). */
export function KeyRow({
  color,
  label,
  value,
}: {
  color: string
  label: ReactNode
  value?: ReactNode
}) {
  return (
    <span className="flex items-center gap-2">
      <span className="size-2.5 shrink-0 rounded-full" style={{ background: color }} aria-hidden />
      <span className="min-w-0 flex-1 truncate text-muted">{label}</span>
      {value !== undefined && <span className="tabular font-semibold text-text">{value}</span>}
    </span>
  )
}
