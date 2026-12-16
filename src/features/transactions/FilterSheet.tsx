import { addMonths, startOfMonth, startOfYear } from 'date-fns'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useAccounts, useCategories, useCategoryName, useTags } from '../../shared/data/hooks'
import type { TransactionType } from '../../shared/db/types'
import { toDateInput } from '../../shared/lib/dates'
import { parseAmount, toMajor } from '../../shared/lib/money'
import { Chip, Label, PrimaryButton, TextField } from '../../shared/ui/Field'
import { Sheet } from '../../shared/ui/Sheet'
import type { TxFilter } from './filters'

type PeriodPreset = 'all' | 'month' | 'prev' | '3m' | 'year' | 'custom'

function presetRange(p: PeriodPreset): { from?: number; to?: number } {
  const now = new Date()
  const m = startOfMonth(now)
  switch (p) {
    case 'month':
      return { from: m.getTime() }
    case 'prev':
      return { from: addMonths(m, -1).getTime(), to: m.getTime() }
    case '3m':
      return { from: addMonths(m, -2).getTime() }
    case 'year':
      return { from: startOfYear(now).getTime() }
    default:
      return {}
  }
}

function detectPreset(f: TxFilter): PeriodPreset {
  if (f.from === undefined && f.to === undefined) return 'all'
  for (const p of ['month', 'prev', '3m', 'year'] as const) {
    const r = presetRange(p)
    if (r.from === f.from && r.to === f.to) return p
  }
  return 'custom'
}

const dayStart = (s: string) => (s ? new Date(`${s}T00:00`).getTime() : undefined)
const dayEndExclusive = (s: string) =>
  s ? new Date(`${s}T00:00`).getTime() + 86_400_000 : undefined

export function FilterSheet({
  open,
  onClose,
  value,
  onApply,
  resultCount,
}: {
  open: boolean
  onClose: () => void
  value: TxFilter
  onApply: (f: TxFilter) => void
  resultCount: (f: TxFilter) => number
}) {
  const { t } = useTranslation()
  const accounts = useAccounts()
  const categories = useCategories()
  const tags = useTags()
  const catName = useCategoryName()
  const [f, setF] = useState<TxFilter>(value)
  const [preset, setPreset] = useState<PeriodPreset>('all')
  const [minText, setMinText] = useState('')
  const [maxText, setMaxText] = useState('')

  useEffect(() => {
    if (!open) return
    setF(value)
    setPreset(detectPreset(value))
    setMinText(value.minAmount !== undefined ? String(toMajor(value.minAmount)) : '')
    setMaxText(value.maxAmount !== undefined ? String(toMajor(value.maxAmount)) : '')
  }, [open, value])

  const set = (patch: Partial<TxFilter>) => setF((x) => ({ ...x, ...patch }))
  const toggle = <K extends keyof TxFilter>(k: K, v: TxFilter[K]) =>
    set({ [k]: f[k] === v ? undefined : v } as Partial<TxFilter>)

  const kindCats = categories.filter(
    (c) =>
      !c.parentId &&
      (f.type === 'income'
        ? c.kind === 'income'
        : f.type === 'expense'
          ? c.kind === 'expense'
          : true),
  )

  const final: TxFilter = {
    ...f,
    minAmount: minText ? (parseAmount(minText) ?? undefined) : undefined,
    maxAmount: maxText ? (parseAmount(maxText) ?? undefined) : undefined,
  }

  return (
    <Sheet open={open} onClose={onClose} title={t('filters.title')}>
      <div className="flex flex-col gap-5">
        <div>
          <Label>{t('filters.type')}</Label>
          <div className="flex flex-wrap gap-2">
            <Chip active={!f.type} onClick={() => set({ type: undefined })}>
              {t('filters.all')}
            </Chip>
            {(['expense', 'income', 'transfer'] as TransactionType[]).map((tp) => (
              <Chip
                key={tp}
                active={f.type === tp}
                onClick={() => set({ type: tp, categoryId: undefined })}
              >
                {t(`filters.types.${tp}`)}
              </Chip>
            ))}
          </div>
        </div>

        <div>
          <Label>{t('filters.period')}</Label>
          <div className="flex flex-wrap gap-2">
            {(['all', 'month', 'prev', '3m', 'year', 'custom'] as PeriodPreset[]).map((p) => (
              <Chip
                key={p}
                active={preset === p}
                onClick={() => {
                  setPreset(p)
                  // "all" must clear both ends, so set them explicitly
                  if (p !== 'custom') {
                    const r = presetRange(p)
                    set({ from: r.from, to: r.to })
                  }
                }}
              >
                {t(`filters.periods.${p}`)}
              </Chip>
            ))}
          </div>
          {preset === 'custom' && (
            <div className="mt-3 grid grid-cols-2 gap-2">
              <TextField
                type="date"
                label={t('filters.from')}
                value={f.from ? toDateInput(f.from) : ''}
                onChange={(e) => set({ from: dayStart(e.target.value) })}
              />
              <TextField
                type="date"
                label={t('filters.to')}
                value={f.to ? toDateInput(f.to - 1) : ''}
                onChange={(e) => set({ to: dayEndExclusive(e.target.value) })}
              />
            </div>
          )}
        </div>

        {accounts.length > 0 && (
          <div>
            <Label>{t('filters.account')}</Label>
            <div className="flex flex-wrap gap-2">
              {accounts.map((a) => (
                <Chip
                  key={a.id}
                  color={a.color}
                  active={f.accountId === a.id}
                  onClick={() => toggle('accountId', a.id)}
                >
                  {a.name}
                </Chip>
              ))}
            </div>
          </div>
        )}

        {f.type !== 'transfer' && (
          <div>
            <Label>{t('filters.category')}</Label>
            <div className="flex flex-wrap gap-2">
              {kindCats.map((c) => (
                <Chip
                  key={c.id}
                  color={c.color}
                  active={f.categoryId === c.id}
                  onClick={() => toggle('categoryId', c.id)}
                >
                  {catName(c)}
                </Chip>
              ))}
            </div>
          </div>
        )}

        {tags.length > 0 && (
          <div>
            <Label>{t('tags.title')}</Label>
            <div className="flex flex-wrap gap-2">
              {tags.map((tg) => (
                <Chip
                  key={tg.id}
                  color={tg.color}
                  active={f.tagId === tg.id}
                  onClick={() => toggle('tagId', tg.id)}
                >
                  #{tg.name}
                </Chip>
              ))}
            </div>
          </div>
        )}

        <div>
          <Label>{t('filters.amount')}</Label>
          <div className="grid grid-cols-2 gap-2">
            <TextField
              inputMode="decimal"
              placeholder={t('filters.min')}
              value={minText}
              onChange={(e) => setMinText(e.target.value)}
            />
            <TextField
              inputMode="decimal"
              placeholder={t('filters.max')}
              value={maxText}
              onChange={(e) => setMaxText(e.target.value)}
            />
          </div>
        </div>

        <div className="grid grid-cols-[1fr_2fr] gap-2">
          <PrimaryButton
            tone="ghost"
            onClick={() => {
              onApply({ text: value.text, accountId: value.accountId })
              onClose()
            }}
          >
            {t('filters.reset')}
          </PrimaryButton>
          <PrimaryButton
            onClick={() => {
              onApply(final)
              onClose()
            }}
          >
            {t('filters.show', { count: resultCount(final) })}
          </PrimaryButton>
        </div>
      </div>
    </Sheet>
  )
}
