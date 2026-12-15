import { AnimatePresence, motion } from 'motion/react'
import { X } from 'lucide-react'
import { useEffect, useRef, type ReactNode } from 'react'
import { closeBackEntry, openBackEntry } from './backStack'
import { createPortal } from 'react-dom'
import { useTranslation } from 'react-i18next'

interface Props {
  open: boolean
  onClose: () => void
  title: string
  children: ReactNode
  /** optional element left of the title (e.g. back button) */
  leading?: ReactNode
  /** phone "back" inside the sheet (e.g. from a sub-view to the main one); omit to close */
  onBack?: () => void
}

/** Bottom sheet on phones, centred dialog on wide screens. */
export function Sheet({ open, onClose, title, children, leading, onBack }: Props) {
  const { t } = useTranslation()
  const onCloseRef = useRef(onClose)
  const onBackRef = useRef(onBack)

  // keep the latest handlers for the back gesture
  useEffect(() => {
    onCloseRef.current = onClose
    onBackRef.current = onBack
  })

  // phone "back" closes this sheet (or steps back inside it) instead of leaving the page
  useEffect(() => {
    if (!open) return
    const id = openBackEntry(
      () => onCloseRef.current(),
      () => {
        if (!onBackRef.current) return false
        onBackRef.current()
        return true
      },
    )
    return () => {
      closeBackEntry(id)
    }
  }, [open])

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onClose])

  return createPortal(
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center">
          <motion.div
            className="absolute inset-0 bg-black/50"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
          />
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-label={title}
            className="glass-bar relative max-h-[92dvh] w-full max-w-lg overflow-y-auto overscroll-contain rounded-t-[28px] p-5 pb-[calc(env(safe-area-inset-bottom)+24px)] sm:rounded-[28px] sm:pb-6"
            initial={{ y: 40, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: 40, opacity: 0 }}
            transition={{ type: 'spring', stiffness: 420, damping: 36 }}
          >
            <div className="mx-auto mb-3 h-1.5 w-10 rounded-full bg-muted/40 sm:hidden" />
            <div className="mb-4 flex items-center justify-between">
              <div className="flex min-w-0 items-center gap-1">
                {leading}
                <h2 className="truncate text-lg font-semibold">{title}</h2>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label={t('common.close')}
                className="grid size-11 place-items-center rounded-full text-muted hover:bg-surface-2 hover:text-text"
              >
                <X size={20} />
              </button>
            </div>
            {children}
          </motion.div>
        </div>
      )}
    </AnimatePresence>,
    document.body,
  )
}
