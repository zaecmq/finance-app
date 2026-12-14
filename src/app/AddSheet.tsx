import { ArrowDownLeft, ArrowLeftRight, ArrowUpRight } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Badge } from '../shared/ui/Page'
import { RoundAction } from '../shared/ui/RoundAction'
import { Sheet } from '../shared/ui/Sheet'
import { useAddSheet } from './nav'

/** Phase 0 placeholder: the real form (amount keypad, categories…) arrives in Phase 1. */
export function AddSheet() {
  const { t } = useTranslation()
  const { open, hide } = useAddSheet()

  return (
    <Sheet open={open} onClose={hide} title={t('actions.add')}>
      <div className="flex justify-around py-2">
        <RoundAction icon={ArrowUpRight} label={t('actions.expense')} tone="expense" />
        <RoundAction icon={ArrowDownLeft} label={t('actions.income')} tone="income" />
        <RoundAction icon={ArrowLeftRight} label={t('actions.transfer')} />
      </div>
      <div className="mt-4 flex justify-center">
        <Badge>{t('common.comingIn', { phase: 1 })}</Badge>
      </div>
    </Sheet>
  )
}
