import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useAccounts, useCategories } from '../../shared/data/hooks'
import { db } from '../../shared/db/db'
import type { Transaction } from '../../shared/db/types'
import { composeDate, toDateInput } from '../../shared/lib/dates'
import { haptic } from '../../shared/lib/haptic'
import { formatMoney, parseAmount, toMajor } from '../../shared/lib/money'
import { convert } from '../../shared/lib/rates'
import { Chip, Label, PrimaryButton, TextField } from '../../shared/ui/Field'
import { Sheet } from '../../shared/ui/Sheet'
import { toast } from '../../shared/ui/Toast'
import { useRates } from '../rates/useRates'
import type { Obligation } from './calc'
import { usePeriodLabel } from './labels'

/** "Paid": records the tax as an expense (category Taxes) marked with the tax and its period. */
export function PaySheet({
  obligation: o,
  onClose,
}: {
  obligation: Obligation | null
  onClose: () => void
}) {
  const { t, i18n } = useTranslation()
  const lang = i18n.language
  const accounts = useAccounts().filter((a) => !a.deletedAt && !a.archived)
  const categories = useCategories()
  const { rates } = useRates()
  const periodLabel = usePeriodLabel()
  const [amount, setAmount] = useState('')
  const [from, setFrom] = useState('')
  const [day, setDay] = useState('')

  useEffect(() => {
    if (!o) return
    setAmount(String(toMajor(Math.max(0, o.amount - o.paid), 'UAH')).replace('.', ','))
    // a ФОП account in hryvnias first, then any in hryvnias, then anything
    const pick =
      accounts.find((a) => a.isFop && a.currency === 'UAH') ??
      accounts.find((a) => a.currency === 'UAH') ??
      accounts[0]
    setFrom(pick?.id ?? '')
    setDay(toDateInput(Date.now()))
    // eslint-disable-next-line react-hooks/exhaustive-deps -- fill only when it opens
  }, [o?.id])

  if (!o) return null
  const uah = parseAmount(amount || '0', 'UAH') ?? 0
  const acc = accounts.find((a) => a.id === from)
  const inAcc = acc
    ? acc.currency === 'UAH'
      ? uah
      : convert(uah, 'UAH', acc.currency, rates)
    : null
  const tax = t(`fop.kind.${o.kind}`)
  const period = periodLabel(o)
  const valid = uah > 0 && !!acc && inAcc !== null

  const save = async () => {
    if (!valid || !acc || inAcc === null) return
    const cat = categories.find((c) => c.builtinKey === 'taxes' && c.kind === 'expense')
    await db.transactions.add({
      type: 'expense',
      accountId: acc.id,
      amount: inAcc,
      currency: acc.currency,
      ...(acc.currency !== 'UAH' ? { fxRate: uah / Math.max(1, inAcc) } : {}),
      categoryId: cat?.id,
      tagIds: [],
      note: t('fop.payNote', { tax, period }),
      date: composeDate(day),
      source: 'manual',
      fopTax: o.kind,
      fopPeriod: o.period,
    } as unknown as Transaction)
    haptic(15)
    toast(t('fop.payDone', { amount: formatMoney(uah, 'UAH', { lang }) }))
    onClose()
  }

  return (
    <Sheet open={!!o} onClose={onClose} title={`${tax} · ${period}`}>
      <form
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault()
          void save()
        }}
      >
        <TextField
          label={t('fop.payAmount')}
          inputMode="decimal"
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
        />
        <div>
          <Label>{t('fop.payFrom')}</Label>
          <div className="flex flex-wrap gap-2">
            {accounts.map((a) => (
              <Chip key={a.id} active={from === a.id} onClick={() => setFrom(a.id)}>
                {a.name}
              </Chip>
            ))}
          </div>
          {acc && acc.currency !== 'UAH' && inAcc !== null && (
            <p className="mt-1.5 px-1 text-xs text-muted">
              = {formatMoney(inAcc, acc.currency, { lang })}
            </p>
          )}
        </div>
        <TextField
          label={t('fop.payDate')}
          type="date"
          value={day}
          onChange={(e) => setDay(e.target.value)}
        />
        <PrimaryButton type="submit" disabled={!valid}>
          {t('fop.pay')}
        </PrimaryButton>
      </form>
    </Sheet>
  )
}
