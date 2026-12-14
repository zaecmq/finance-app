import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { PrimaryButton } from './Field'
import { Sheet } from './Sheet'

export function ConfirmSheet({
  open,
  title,
  children,
  confirmLabel,
  danger,
  onConfirm,
  onClose,
}: {
  open: boolean
  title: string
  children?: ReactNode
  confirmLabel: string
  danger?: boolean
  onConfirm: () => void
  onClose: () => void
}) {
  const { t } = useTranslation()
  return (
    <Sheet open={open} onClose={onClose} title={title}>
      {children && <div className="mb-5 text-[15px] text-muted">{children}</div>}
      <div className="flex flex-col gap-2">
        <PrimaryButton tone={danger ? 'danger' : 'accent'} onClick={onConfirm}>
          {confirmLabel}
        </PrimaryButton>
        <PrimaryButton tone="ghost" onClick={onClose}>
          {t('common.cancel')}
        </PrimaryButton>
      </div>
    </Sheet>
  )
}
