import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router-dom'
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from 'recharts'
import { useCategories, useCategoryName } from '../../shared/data/hooks'
import type { Transaction } from '../../shared/db/types'
import type { RatesToUAH } from '../../shared/lib/rates'
import { IconBadge } from '../../shared/ui/Field'
import { GlassCard } from '../../shared/ui/GlassCard'
import { Segmented } from '../../shared/ui/Segmented'
import { byCategory, foldSlices, type CategorySlice } from './calc'
import { KeyRow, money, TipBox } from './chartKit'
import { Money } from '../../shared/ui/Money'

const REST_COLOR = '#6b6488'
const NONE_COLOR = '#94A3B8'

/**
 * Where the money went in the chosen month: a ring with at most 6 parts for the
 * at-a-glance picture + the full ranked list with exact sums (the list is the table view).
 */
export function CategoryBreakdown({
  txs,
  rates,
  from,
  to,
}: {
  txs: Transaction[]
  rates: RatesToUAH | undefined
  from: number
  to: number
}) {
  const { t, i18n } = useTranslation()
  const lang = i18n.language
  const navigate = useNavigate()
  const categories = useCategories()
  const catName = useCategoryName()
  const [kind, setKind] = useState<'expense' | 'income'>('expense')
  const [open, setOpen] = useState<string | null>(null)
  const byId = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories])
  const { total, slices } = useMemo(
    () => byCategory(txs, categories, rates, from, to, kind),
    [txs, categories, rates, from, to, kind],
  )
  const ring = foldSlices(slices, 6)
  const fmt = (v: number) => money(v, lang)
  const m = (...a: Parameters<typeof fmt>) => <Money>{fmt(...a)}</Money>
  const pct = (s: number) =>
    `${(s * 100).toLocaleString(lang, { maximumFractionDigits: s < 0.1 ? 1 : 0 })}%`
  const meta = (s: CategorySlice) => {
    if (s.id === '__rest')
      return { name: t('analytics.rest'), color: REST_COLOR, icon: 'circle-ellipsis' }
    const c = s.id ? byId.get(s.id) : undefined
    return { name: catName(c), color: c?.color ?? NONE_COLOR, icon: c?.icon ?? 'circle-ellipsis' }
  }

  return (
    <GlassCard className="flex flex-col gap-4">
      <Segmented<'expense' | 'income'>
        ariaLabel={t('analytics.byCategory')}
        size="sm"
        value={kind}
        onChange={setKind}
        options={[
          { value: 'expense', label: t('analytics.spending') },
          { value: 'income', label: t('analytics.incomes') },
        ]}
      />
      {total === 0 ? (
        <p className="py-8 text-center text-sm text-muted">{t('analytics.noData')}</p>
      ) : (
        <>
          <div className="relative mx-auto h-56 w-56">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={ring}
                  dataKey="value"
                  nameKey="id"
                  innerRadius="68%"
                  outerRadius="100%"
                  paddingAngle={ring.length > 1 ? 1.5 : 0}
                  cornerRadius={4}
                  stroke="none"
                  startAngle={90}
                  endAngle={-270}
                  isAnimationActive={false}
                >
                  {ring.map((s) => (
                    <Cell key={s.id ?? 'none'} fill={meta(s).color} />
                  ))}
                </Pie>
                <Tooltip
                  content={({ active, payload }) => {
                    const s = active
                      ? (payload?.[0]?.payload as CategorySlice | undefined)
                      : undefined
                    if (!s) return null
                    const x = meta(s)
                    return (
                      <TipBox title={x.name}>
                        <KeyRow color={x.color} label={pct(s.share)} value={m(s.value)} />
                      </TipBox>
                    )
                  }}
                />
              </PieChart>
            </ResponsiveContainer>
            <div className="pointer-events-none absolute inset-0 grid place-items-center text-center">
              <div>
                <p className="text-xs text-muted">
                  {kind === 'expense' ? t('analytics.spent') : t('analytics.earned')}
                </p>
                <p className="tabular text-xl font-bold">{m(total)}</p>
              </div>
            </div>
          </div>

          <ul className="flex flex-col gap-1">
            {slices.map((s) => {
              const x = meta(s)
              const key = s.id ?? 'none'
              return (
                <li key={key}>
                  <button
                    type="button"
                    onClick={() =>
                      s.subs.length
                        ? setOpen(open === key ? null : key)
                        : s.id && navigate(`/transactions?category=${s.id}`)
                    }
                    className="flex min-h-14 w-full items-center gap-3 rounded-2xl px-1.5 py-1.5 text-left hover:bg-surface-2/50"
                  >
                    <IconBadge icon={x.icon} color={x.color} size={38} />
                    <span className="min-w-0 flex-1">
                      <span className="flex items-baseline gap-2">
                        <span className="min-w-0 flex-1 truncate font-medium">{x.name}</span>
                        <span className="tabular shrink-0 font-semibold">{m(s.value)}</span>
                      </span>
                      <span className="mt-1 flex items-center gap-2">
                        <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-surface-2">
                          <span
                            className="block h-full rounded-full"
                            style={{
                              width: `${Math.max(1.5, s.share * 100)}%`,
                              background: x.color,
                            }}
                          />
                        </span>
                        <span className="tabular w-11 shrink-0 text-right text-xs text-muted">
                          {pct(s.share)}
                        </span>
                      </span>
                    </span>
                  </button>
                  {open === key && (
                    <ul className="mb-1 ml-14 flex flex-col gap-0.5 border-l border-line pl-3">
                      {s.subs.map((sub) => (
                        <li key={sub.id} className="flex items-baseline gap-2 py-1 text-sm">
                          <span className="min-w-0 flex-1 truncate text-muted">
                            {catName(byId.get(sub.id))}
                          </span>
                          <span className="tabular">{m(sub.value)}</span>
                        </li>
                      ))}
                      {s.value - s.subs.reduce((a, b) => a + b.value, 0) > 0 && (
                        <li className="flex items-baseline gap-2 py-1 text-sm">
                          <span className="min-w-0 flex-1 truncate text-muted">
                            {t('analytics.direct')}
                          </span>
                          <span className="tabular">
                            {m(s.value - s.subs.reduce((a, b) => a + b.value, 0))}
                          </span>
                        </li>
                      )}
                    </ul>
                  )}
                </li>
              )
            })}
          </ul>
        </>
      )}
    </GlassCard>
  )
}
