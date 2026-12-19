import { Unlink } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { db } from '../../shared/db/db'
import { ConfirmSheet } from '../../shared/ui/Confirm'
import { toast } from '../../shared/ui/Toast'
import type { ExchangeHolding } from '../savings/types'

/** a wallet row's "disconnect": it leaves Savings (the wallet itself is not touched) */
export function DisconnectButton({ wallet }: { wallet: ExchangeHolding }) {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)
  return (
    <>
      <button
        type="button"
        aria-label={t('wallets.disconnect')}
        title={t('wallets.disconnect')}
        onClick={() => setOpen(true)}
        className="grid size-10 shrink-0 place-items-center rounded-full bg-expense/10 text-expense ring-1 ring-expense/30"
      >
        <Unlink size={16} />
      </button>
      <ConfirmSheet
        open={open}
        title={t('wallets.disconnectTitle', { name: wallet.name })}
        confirmLabel={t('wallets.disconnect')}
        danger
        onConfirm={async () => {
          await db.holdings.update(wallet.id, { deletedAt: Date.now() })
          setOpen(false)
          toast(t('wallets.disconnected'))
        }}
        onClose={() => setOpen(false)}
      >
        {t('ton.deleteText')}
      </ConfirmSheet>
    </>
  )
}
