import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { db } from '../../shared/db/db'
import { composeDate, toDateInput } from '../../shared/lib/dates'
import { parseAmount, toMajor } from '../../shared/lib/money'
import { PrimaryButton, TextField } from '../../shared/ui/Field'
import { Sheet } from '../../shared/ui/Sheet'
import { toast } from '../../shared/ui/Toast'
import { bondLots, formatQty } from './calc'
import { useCryptoPrices } from './hooks'
import { cryptoLots, withBondLots, withCryptoLots } from './stack'
import { useHoldingSheets } from './store'
import type { Holding } from './types'

const numIn = (s: string) => Number(s.replace(/\s/g, '').replace(',', '.'))

/** "Поповнити" a deposit / Earn, or "Докупити" more coins / bonds into the same position. */
export function TopUpSheet() {
  const { t } = useTranslation()
  const { topUpId, closeTopUp } = useHoldingSheets()
  const h = useLiveQuery(() => (topUpId ? db.holdings.get(topUpId) : undefined), [topUpId])
  const [amount, setAmount] = useState('')
  const [qty, setQty] = useState('')
  const [price, setPrice] = useState('')
  const [day, setDay] = useState(() => toDateInput(Date.now()))
  const { prices } = useCryptoPrices(h?.kind === 'crypto' ? [h.coinId] : [])
  const live = h?.kind === 'crypto' ? prices?.[h.coinId] : undefined

  useEffect(() => {
    if (!topUpId) return
    setAmount('')
    setQty('')
    setPrice('')
    setDay(toDateInput(Date.now()))
  }, [topUpId])

  if (!h)
    return (
      <Sheet open={false} onClose={closeTopUp} title="">
        {null}
      </Sheet>
    )

  const isMoney = h.kind === 'deposit' || h.kind === 'earn'
  // today → right now (so it counts immediately); other days → that date
  const date = day ? composeDate(day) : NaN
  let valid = false
  if (isMoney) valid = (parseAmount(amount, h.currency) ?? 0) > 0 && !!date
  else if (h.kind === 'crypto') valid = numIn(qty) > 0 && price.trim() !== '' && numIn(price) >= 0
  else if (h.kind === 'bond')
    valid =
      Number.isInteger(numIn(qty)) &&
      numIn(qty) > 0 &&
      (parseAmount(price, h.currency) ?? 0) > 0 &&
      !!date

  const save = async () => {
    if (!valid) return
    if (h.kind === 'deposit' || h.kind === 'earn') {
      const add = { date, amount: parseAmount(amount, h.currency)! }
      await db.holdings.put({ ...h, topUps: [...(h.topUps ?? []), add] } as Holding)
    } else if (h.kind === 'crypto') {
      const next = withCryptoLots(h, [
        ...cryptoLots(h),
        { qty: formatQty(numIn(qty)), cost: numIn(price) },
      ])
      await db.holdings.put(next)
    } else if (h.kind === 'bond') {
      const lot = { qty: numIn(qty), price: parseAmount(price, h.currency)!, date }
      await db.holdings.put(withBondLots(h, [...bondLots(h), lot]))
    }
    toast(isMoney ? t('savings.top.doneTopUp') : t('savings.top.doneBuy'))
    closeTopUp()
  }

  return (
    <Sheet
      open={!!topUpId}
      onClose={closeTopUp}
      title={`${isMoney ? t('savings.top.topUp') : t('savings.top.buy')} · ${h.name}`}
    >
      <form
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault()
          void save()
        }}
      >
        {isMoney && (
          <>
            <TextField
              label={t('savings.top.amount', { cur: h.currency })}
              inputMode="decimal"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              placeholder="5 000"
              autoFocus
            />
            <p className="-mt-2 px-1 text-xs text-muted">{t('savings.top.moneyHint')}</p>
          </>
        )}
        {h.kind === 'crypto' && (
          <>
            <div className="grid grid-cols-2 gap-2">
              <TextField
                label={t('savings.form.lotQty', { symbol: h.symbol.toUpperCase() })}
                inputMode="decimal"
                value={qty}
                onChange={(e) => setQty(e.target.value)}
                placeholder="1"
                autoFocus
              />
              <TextField
                label={t('savings.form.lotCost')}
                inputMode="decimal"
                value={price}
                onChange={(e) => setPrice(e.target.value)}
                placeholder="100"
              />
            </div>
            {live !== undefined && numIn(qty) > 0 && !price && (
              <button
                type="button"
                onClick={() =>
                  setPrice(String(Math.round(numIn(qty) * live * 100) / 100).replace('.', ','))
                }
                className="-mt-2 self-start px-1 text-xs font-medium text-lavender"
              >
                {t('savings.form.atCurrentPrice', {
                  value: Math.round(numIn(qty) * live * 100) / 100,
                })}
              </button>
            )}
          </>
        )}
        {h.kind === 'bond' && (
          <div className="grid grid-cols-2 gap-2">
            <TextField
              label={t('savings.form.quantityBonds')}
              inputMode="numeric"
              value={qty}
              onChange={(e) => setQty(e.target.value.replace(/\D/g, ''))}
              placeholder="5"
              autoFocus
            />
            <TextField
              label={t('savings.form.price')}
              inputMode="decimal"
              value={price}
              onChange={(e) => setPrice(e.target.value)}
              placeholder={String(toMajor(h.nominal, h.currency))}
            />
          </div>
        )}
        {h.kind !== 'crypto' && (
          <TextField
            label={t('savings.top.date')}
            type="date"
            value={day}
            onChange={(e) => setDay(e.target.value)}
          />
        )}
        <PrimaryButton type="submit" disabled={!valid}>
          {isMoney ? t('savings.top.topUp') : t('savings.top.buy')}
        </PrimaryButton>
      </form>
    </Sheet>
  )
}
