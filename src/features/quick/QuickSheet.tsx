import { ArrowLeftRight, Check, PencilLine, Plus } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useAccountSheet, useQuickSheet, useTxSheet } from '../../app/nav'
import { useAccounts, useCategories, useCategoryName } from '../../shared/data/hooks'
import { db } from '../../shared/db/db'
import { setSetting, useSetting } from '../../shared/db/settings'
import type { Transaction } from '../../shared/db/types'
import { shortDayLabel } from '../../shared/lib/dates'
import { haptic } from '../../shared/lib/haptic'
import { formatMoney } from '../../shared/lib/money'
import { rateOf } from '../../shared/lib/rates'
import { Chip, IconBadge, PrimaryButton } from '../../shared/ui/Field'
import { Sheet } from '../../shared/ui/Sheet'
import { toast } from '../../shared/ui/Toast'
import { useRates } from '../rates/useRates'
import { parseQuick, type QuickDraft } from './parse'

const EXAMPLES = [
  'кава 60',
  'таксі 150 моно',
  'зп 25 000',
  '+500 кешбек',
  'зняв 1000 моно',
  'продукти 640 вчора',
]

/** "кава 60" → preview → save. Several entries: separate with ";" or new lines. */
export function QuickSheet() {
  const { t, i18n } = useTranslation()
  const lang = i18n.language
  const { open, text: initial, hide } = useQuickSheet()
  const showDraft = useTxSheet((s) => s.showDraft)
  const showAccount = useAccountSheet((s) => s.show)
  const accounts = useAccounts()
  const categories = useCategories()
  const catName = useCategoryName()
  const learned = useSetting('quick.learned')
  const lastAccountId = useSetting('tx.lastAccountId')
  const { rates } = useRates()
  const [text, setText] = useState('')
  const input = useRef<HTMLTextAreaElement>(null)

  useEffect(() => {
    if (!open) return
    setText(initial)
    // focus after the sheet animation so the keyboard opens on phones
    const id = setTimeout(() => input.current?.focus(), 120)
    return () => clearTimeout(id)
  }, [open, initial])

  const drafts = useMemo(
    () =>
      parseQuick(text, {
        accounts,
        categories,
        learned,
        defaultAccountId: lastAccountId,
        rates,
      }),
    [text, accounts, categories, learned, lastAccountId, rates],
  )
  const ready = drafts.filter(
    (d): d is QuickDraft =>
      !!d && !!d.accountId && d.amount > 0 && (d.type !== 'transfer' || !!d.toAccountId),
  )
  const byId = new Map(accounts.map((a) => [a.id, a]))
  const cats = new Map(categories.map((c) => [c.id, c]))
  const noAccounts = accounts.filter((a) => !a.archived).length === 0

  const save = async () => {
    if (!ready.length || ready.length !== drafts.length) return
    const rows = ready.map(
      (d) =>
        ({
          type: d.type,
          accountId: d.accountId!,
          toAccountId: d.type === 'transfer' ? d.toAccountId : undefined,
          amount: d.amount,
          currency: d.currency,
          toAmount: d.toAmount,
          fxRate: d.currency === 'UAH' ? undefined : rateOf(d.currency, rates),
          categoryId: d.type === 'transfer' ? undefined : d.categoryId,
          tagIds: [],
          note: d.note,
          date: d.date,
          source: 'quick_text',
        }) as unknown as Transaction,
    )
    await db.transactions.bulkAdd(rows)
    void setSetting('tx.lastAccountId', rows[rows.length - 1]!.accountId)
    haptic()
    toast(rows.length > 1 ? t('quick.savedMany', { count: rows.length }) : t('tx.added'))
    setText('')
    hide()
  }

  const correct = (d: QuickDraft) => {
    hide()
    showDraft(d)
  }

  return (
    <Sheet open={open} onClose={hide} title={t('quick.title')}>
      <div className="flex flex-col gap-3">
        <textarea
          ref={input}
          value={text}
          rows={2}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault()
              void save()
            }
          }}
          enterKeyHint="done"
          placeholder={t('quick.placeholder')}
          className="min-h-14 w-full resize-none rounded-2xl bg-surface-2/80 px-4 py-3 text-lg text-text ring-1 ring-line outline-none placeholder:text-muted/70 focus:ring-2 focus:ring-accent-soft"
        />

        {!text.trim() && (
          <div className="flex flex-col gap-2">
            <p className="px-1 text-sm text-muted">{t('quick.hint')}</p>
            <div className="-mx-1 flex flex-wrap gap-2 px-1">
              {EXAMPLES.map((ex) => (
                <Chip key={ex} onClick={() => setText(ex)}>
                  {ex}
                </Chip>
              ))}
            </div>
          </div>
        )}

        {noAccounts && (
          <PrimaryButton tone="ghost" onClick={() => showAccount()}>
            <Plus size={18} />
            {t('accounts.new')}
          </PrimaryButton>
        )}

        {drafts.map((d, i) => {
          if (!d)
            return (
              <div
                key={i}
                className="rounded-2xl bg-surface-2/40 px-3 py-3 text-sm text-muted ring-1 ring-line"
              >
                {t('quick.noAmount')}
              </div>
            )
          const acc = d.accountId ? byId.get(d.accountId) : undefined
          const to = d.toAccountId ? byId.get(d.toAccountId) : undefined
          const cat = d.categoryId ? cats.get(d.categoryId) : undefined
          const isTransfer = d.type === 'transfer'
          const title = isTransfer ? t('actions.transfer') : catName(cat)
          const sub = [
            isTransfer
              ? `${acc?.name ?? '?'} → ${to?.name ?? '?'}`
              : (acc?.name ?? t('quick.noAccount')),
            d.note && !isTransfer ? d.note : '',
            shortDayLabel(d.date, lang, {
              today: t('dates.today'),
              yesterday: t('dates.yesterday'),
            }),
            d.converted
              ? `= ${formatMoney(d.converted.amount, d.converted.currency, { lang })}`
              : '',
          ]
            .filter(Boolean)
            .join(' · ')
          return (
            <div
              key={i}
              className="flex items-center gap-3 rounded-2xl bg-surface-2/50 px-2.5 py-2 ring-1 ring-line"
            >
              {isTransfer ? (
                <IconBadge icon={ArrowLeftRight} color="#A78BFA" size={42} />
              ) : (
                <IconBadge
                  icon={cat?.icon ?? 'circle-ellipsis'}
                  color={cat?.color ?? '#94A3B8'}
                  size={42}
                />
              )}
              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium">{title}</span>
                <span className="block truncate text-sm text-muted">{sub}</span>
              </span>
              <span
                className={`tabular shrink-0 text-right font-semibold ${d.type === 'income' ? 'text-income' : isTransfer ? 'text-muted' : ''}`}
              >
                {formatMoney(d.type === 'expense' ? -d.amount : d.amount, d.currency, {
                  lang,
                  signed: d.type === 'income',
                })}
                {d.toAmount !== undefined && to && (
                  <span className="block text-xs font-normal">
                    → {formatMoney(d.toAmount, to.currency, { lang })}
                  </span>
                )}
              </span>
              <button
                type="button"
                aria-label={t('quick.correct')}
                onClick={() => correct(d)}
                className="grid size-10 shrink-0 place-items-center rounded-full text-muted hover:bg-surface-2 hover:text-text"
              >
                <PencilLine size={18} />
              </button>
            </div>
          )
        })}

        {text.trim() && (
          <PrimaryButton
            disabled={!ready.length || ready.length !== drafts.length}
            onClick={() => void save()}
          >
            <Check size={18} />
            {ready.length > 1 ? t('quick.saveMany', { count: ready.length }) : t('common.save')}
          </PrimaryButton>
        )}
        {text.trim() && ready.length > 0 && (
          <p className="px-1 text-center text-xs text-muted">{t('quick.correctHint')}</p>
        )}
      </div>
    </Sheet>
  )
}
