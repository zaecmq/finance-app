import { useLiveQuery } from 'dexie-react-hooks'
import { Archive, ArchiveRestore, Trash2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useAccountSheet } from '../../app/nav'
import { useAccounts, useBalances, useTransactions } from '../../shared/data/hooks'
import { db } from '../../shared/db/db'
import { useSetting } from '../../shared/db/settings'
import type { Account, AccountType, Bank } from '../../shared/db/types'
import { decimalsOf, parseAmount, toMajor } from '../../shared/lib/money'
import { ConfirmSheet } from '../../shared/ui/Confirm'
import { Chip, Label, PrimaryButton, TextField } from '../../shared/ui/Field'
import { ColorPicker, IconPicker } from '../../shared/ui/Pickers'
import { Sheet } from '../../shared/ui/Sheet'
import { Switch } from '../../shared/ui/Switch'
import { toast } from '../../shared/ui/Toast'

export const ACCOUNT_TYPES: AccountType[] = [
  'bank_card',
  'cash',
  'bank_jar',
  'deposit',
  'bond',
  'crypto_exchange',
  'broker',
  'other',
]
const TYPE_ICON: Record<AccountType, string> = {
  cash: 'banknote',
  bank_card: 'credit-card',
  bank_jar: 'piggy-bank',
  deposit: 'landmark',
  bond: 'landmark',
  crypto_exchange: 'bitcoin',
  broker: 'trending-up',
  other: 'wallet',
}
const WITH_BANK: AccountType[] = ['bank_card', 'bank_jar', 'deposit']
const BANKS: Bank[] = ['monobank', 'privatbank', 'other']
export const ACCOUNT_CURRENCIES = ['UAH', 'USD', 'EUR', 'USDT', 'PLN', 'GBP']

const majorString = (minor: number, cur: string) => String(toMajor(minor, cur)).replace('.', ',')

export function AccountForm() {
  const { t } = useTranslation()
  const { open, editId, hide } = useAccountSheet()
  const accounts = useAccounts()
  const transactions = useTransactions()
  const balances = useBalances(accounts, transactions)
  const existing = useLiveQuery(() => (editId ? db.accounts.get(editId) : undefined), [editId])

  const [name, setName] = useState('')
  const [type, setType] = useState<AccountType>('bank_card')
  const [currency, setCurrency] = useState('UAH')
  const [bank, setBank] = useState<Bank | undefined>('monobank')
  const [balance, setBalance] = useState('')
  const [icon, setIcon] = useState(TYPE_ICON.bank_card)
  const [iconTouched, setIconTouched] = useState(false)
  const [color, setColor] = useState('#8B5CF6')
  const [includeInTotal, setIncludeInTotal] = useState(true)
  const [isFop, setIsFop] = useState(false)
  const fopOn = useSetting('fop').enabled
  const [confirmDelete, setConfirmDelete] = useState(false)

  // fill the form when it opens
  useEffect(() => {
    if (!open) return
    if (editId && existing) {
      setName(existing.name)
      setType(existing.type)
      setCurrency(existing.currency)
      setBank(existing.bank)
      setBalance(
        majorString(balances.get(existing.id) ?? existing.initialBalance, existing.currency),
      )
      setIcon(existing.icon)
      setIconTouched(true)
      setColor(existing.color)
      setIncludeInTotal(existing.includeInTotal)
      setIsFop(!!existing.isFop)
    } else if (!editId) {
      setName('')
      setType('bank_card')
      setCurrency('UAH')
      setBank('monobank')
      setBalance('')
      setIcon(TYPE_ICON.bank_card)
      setIconTouched(false)
      setColor('#8B5CF6')
      setIncludeInTotal(true)
      setIsFop(false)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only when opening / record loaded
  }, [open, editId, existing?.id])

  const changeType = (tp: AccountType) => {
    setType(tp)
    if (!iconTouched) setIcon(TYPE_ICON[tp])
    if (!WITH_BANK.includes(tp)) setBank(undefined)
    else if (!bank) setBank('monobank')
  }

  const currencyLocked =
    !!existing &&
    transactions.some((tx) => tx.accountId === existing.id || tx.toAccountId === existing.id)

  const parsedBalance = balance.trim() === '' ? 0 : parseAmount(balance, currency)
  const valid = name.trim().length > 0 && parsedBalance !== null

  const save = async () => {
    if (!valid || parsedBalance === null) return
    const fields = {
      name: name.trim(),
      type,
      currency,
      bank: WITH_BANK.includes(type) ? bank : undefined,
      icon,
      color,
      includeInTotal,
      isFop,
    }
    if (existing) {
      // the user edits the *current* balance → shift the opening balance by the difference
      const current = balances.get(existing.id) ?? existing.initialBalance
      const rescale = 10 ** (decimalsOf(currency) - decimalsOf(existing.currency))
      await db.accounts.update(existing.id, {
        ...fields,
        initialBalance:
          Math.round(existing.initialBalance * rescale) +
          (parsedBalance - Math.round(current * rescale)),
      })
    } else {
      await db.accounts.add({
        ...fields,
        initialBalance: parsedBalance,
        archived: false,
        order: accounts.length ? Math.max(...accounts.map((a) => a.order)) + 1 : 0,
      } as Account)
    }
    toast(t('common.saved'))
    hide()
  }

  const toggleArchive = async () => {
    if (!existing) return
    await db.accounts.update(existing.id, { archived: !existing.archived })
    toast(existing.archived ? t('accounts.restored') : t('accounts.archivedToast'))
    hide()
  }

  const remove = async () => {
    if (!existing) return
    const now = Date.now()
    await db.transaction('rw', db.accounts, db.transactions, async () => {
      await db.accounts.update(existing.id, { deletedAt: now })
      await db.transactions
        .filter((tx) => tx.accountId === existing.id || tx.toAccountId === existing.id)
        .modify({ deletedAt: now })
    })
    setConfirmDelete(false)
    toast(t('accounts.deleted'))
    hide()
  }

  return (
    <>
      <Sheet open={open} onClose={hide} title={editId ? t('accounts.edit') : t('accounts.new')}>
        <form
          className="flex flex-col gap-5"
          onSubmit={(e) => {
            e.preventDefault()
            void save()
          }}
        >
          <TextField
            label={t('accounts.name')}
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={t('accounts.namePlaceholder')}
            maxLength={40}
            autoFocus={!editId}
          />

          <div>
            <Label>{t('accounts.type')}</Label>
            <div className="flex flex-wrap gap-2">
              {ACCOUNT_TYPES.map((tp) => (
                <Chip key={tp} active={type === tp} onClick={() => changeType(tp)}>
                  {t(`accountTypes.${tp}`)}
                </Chip>
              ))}
            </div>
          </div>

          {WITH_BANK.includes(type) && (
            <div>
              <Label>{t('accounts.bank')}</Label>
              <div className="flex flex-wrap gap-2">
                {BANKS.map((b) => (
                  <Chip key={b} active={bank === b} onClick={() => setBank(b)}>
                    {t(`banks.${b}`)}
                  </Chip>
                ))}
              </div>
            </div>
          )}

          <div>
            <Label>{t('accounts.currency')}</Label>
            <div className="flex flex-wrap gap-2">
              {(currencyLocked ? [currency] : ACCOUNT_CURRENCIES).map((c) => (
                <Chip key={c} active={currency === c} onClick={() => setCurrency(c)}>
                  {c}
                </Chip>
              ))}
            </div>
            {currencyLocked && (
              <p className="mt-1.5 px-1 text-xs text-muted">{t('accounts.currencyLocked')}</p>
            )}
          </div>

          <TextField
            label={editId ? t('accounts.currentBalance') : t('accounts.startBalance')}
            value={balance}
            onChange={(e) => setBalance(e.target.value)}
            inputMode="decimal"
            placeholder="0"
            className="tabular text-lg font-semibold"
          />
          {editId && <p className="-mt-3 px-1 text-xs text-muted">{t('accounts.balanceHint')}</p>}

          <div>
            <Label>{t('common.icon')}</Label>
            <IconPicker
              value={icon}
              color={color}
              label={t('common.icon')}
              onChange={(i) => {
                setIcon(i)
                setIconTouched(true)
              }}
            />
          </div>

          <div>
            <Label>{t('common.color')}</Label>
            <ColorPicker value={color} onChange={setColor} label={t('common.color')} />
          </div>

          <div className="flex items-center gap-3 rounded-2xl bg-surface-2/50 p-3 ring-1 ring-line">
            <div className="min-w-0 flex-1">
              <p className="font-medium">{t('accounts.includeInTotal')}</p>
              <p className="text-sm text-muted">{t('accounts.includeInTotalHint')}</p>
            </div>
            <Switch
              checked={includeInTotal}
              onChange={setIncludeInTotal}
              label={t('accounts.includeInTotal')}
            />
          </div>

          {fopOn && (
            <div className="flex items-center gap-3 rounded-2xl bg-surface-2/50 p-3 ring-1 ring-line">
              <div className="min-w-0 flex-1">
                <p className="font-medium">{t('fop.accountToggle')}</p>
                <p className="text-sm text-muted">{t('fop.accountToggleHint')}</p>
              </div>
              <Switch checked={isFop} onChange={setIsFop} label={t('fop.accountToggle')} />
            </div>
          )}

          <PrimaryButton type="submit" disabled={!valid}>
            {t('common.save')}
          </PrimaryButton>

          {existing && (
            <div className="grid grid-cols-2 gap-2">
              <PrimaryButton tone="ghost" onClick={() => void toggleArchive()}>
                {existing.archived ? <ArchiveRestore size={18} /> : <Archive size={18} />}
                {existing.archived ? t('accounts.unarchive') : t('accounts.archive')}
              </PrimaryButton>
              <PrimaryButton tone="danger" onClick={() => setConfirmDelete(true)}>
                <Trash2 size={18} />
                {t('common.delete')}
              </PrimaryButton>
            </div>
          )}
        </form>
      </Sheet>
      <ConfirmSheet
        open={confirmDelete}
        title={t('accounts.deleteTitle')}
        confirmLabel={t('common.delete')}
        danger
        onConfirm={() => void remove()}
        onClose={() => setConfirmDelete(false)}
      >
        {t('accounts.deleteText')}
      </ConfirmSheet>
    </>
  )
}
