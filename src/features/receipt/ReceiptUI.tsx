import { Loader2, Receipt, Sparkles, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Chip } from '../../shared/ui/Field'
import { Sheet } from '../../shared/ui/Sheet'
import type { ScanStage } from './scan'

/** "Receipt" chip: camera or gallery → file. */
export function ReceiptChip({
  onFile,
  busy,
  ai,
  blocked,
}: {
  onFile: (f: File) => void
  busy: boolean
  /** the "receipt with AI" variant */
  ai?: boolean
  /** return true to stop before the camera opens (e.g. no AI key yet) */
  blocked?: () => boolean
}) {
  const { t } = useTranslation()
  const input = useRef<HTMLInputElement>(null)
  return (
    <>
      <Chip active={busy} onClick={() => !busy && !blocked?.() && input.current?.click()}>
        {busy ? (
          <Loader2 size={16} className="animate-spin" aria-hidden />
        ) : ai ? (
          <Sparkles size={16} aria-hidden />
        ) : (
          <Receipt size={16} aria-hidden />
        )}
        {ai ? t('smart.formChip') : t('receipt.chip')}
      </Chip>
      <input
        ref={input}
        type="file"
        accept="image/*"
        hidden
        onChange={(e) => {
          const f = e.target.files?.[0]
          e.target.value = ''
          if (f) onFile(f)
        }}
      />
    </>
  )
}

/** What the scanner is doing right now. */
export function ScanProgress({
  stage,
  progress,
  ai,
}: {
  stage: ScanStage
  progress?: number
  ai?: boolean
}) {
  const { t } = useTranslation()
  const text = ai
    ? t('smart.reading')
    : stage === 'qr'
      ? t('receipt.qr')
      : stage === 'loading'
        ? t('receipt.loading')
        : t('receipt.reading', { pct: Math.round((progress ?? 0) * 100) })
  return (
    <div className="flex items-center gap-2 rounded-2xl bg-surface-2/60 px-3 py-2.5 text-sm ring-1 ring-line">
      <Loader2 size={16} className="shrink-0 animate-spin text-lavender" aria-hidden />
      <span className="min-w-0 flex-1">{text}</span>
    </div>
  )
}

/** Small preview of the attached photo; tap → full size. */
export function ReceiptPhoto({ blob, onRemove }: { blob: Blob; onRemove?: () => void }) {
  const { t } = useTranslation()
  const [url, setUrl] = useState<string>()
  const [open, setOpen] = useState(false)
  useEffect(() => {
    const u = URL.createObjectURL(blob)
    setUrl(u)
    return () => URL.revokeObjectURL(u)
  }, [blob])
  if (!url) return null
  return (
    <div className="flex items-center gap-3 rounded-2xl bg-surface-2/40 p-2 ring-1 ring-line">
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="flex min-w-0 flex-1 items-center gap-3 text-left"
      >
        <img src={url} alt="" className="size-12 shrink-0 rounded-xl object-cover" />
        <span className="min-w-0 truncate text-sm font-medium">{t('receipt.photo')}</span>
      </button>
      {onRemove && (
        <button
          type="button"
          onClick={onRemove}
          aria-label={t('receipt.remove')}
          className="grid size-10 shrink-0 place-items-center rounded-full text-muted hover:bg-surface-2"
        >
          <X size={18} />
        </button>
      )}
      <Sheet open={open} onClose={() => setOpen(false)} title={t('receipt.photo')}>
        <img src={url} alt={t('receipt.photo')} className="w-full rounded-2xl" />
      </Sheet>
    </div>
  )
}
