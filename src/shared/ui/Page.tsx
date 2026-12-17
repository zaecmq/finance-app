import { motion } from 'motion/react'
import { ChevronLeft, type LucideIcon } from 'lucide-react'
import { useLocation, useNavigate } from 'react-router-dom'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { GlassCard } from './GlassCard'

export function Page({
  title,
  children,
  back,
  action,
}: {
  title?: string
  children: ReactNode
  /** show a back arrow: back to the screen it was opened from, or to this route when it was
   *  opened directly (a link, a reload) */
  back?: string
  action?: ReactNode
}) {
  const navigate = useNavigate()
  const location = useLocation()
  const { t } = useTranslation()
  // 'default' = the first screen of this visit: nothing in the app to go back to
  const goBack = () => (location.key !== 'default' ? navigate(-1) : back && navigate(back))
  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.25, ease: 'easeOut' }}
      className="mx-auto w-full max-w-6xl px-4 pt-6 sm:px-6 lg:px-10 lg:pt-10"
    >
      {title && (
        <div className="mb-5 flex items-center gap-2">
          {back && (
            <button
              type="button"
              aria-label={t('common.back')}
              onClick={goBack}
              className="-ml-2 grid size-11 place-items-center rounded-full hover:bg-surface-2"
            >
              <ChevronLeft size={26} aria-hidden />
            </button>
          )}
          <h1 className="min-w-0 flex-1 truncate text-[28px] font-bold tracking-tight lg:text-[32px]">
            {title}
          </h1>
          {action}
        </div>
      )}
      {children}
    </motion.div>
  )
}

/** Friendly placeholder for screens/blocks that arrive in a later phase. */
export function EmptyState({
  icon: Icon,
  title,
  text,
  phase,
}: {
  icon: LucideIcon
  title?: string
  text: string
  phase?: number
}) {
  const { t } = useTranslation()
  return (
    <GlassCard className="flex flex-col items-center gap-3 py-10 text-center">
      <span className="grid size-14 place-items-center rounded-2xl bg-accent/15 text-lavender">
        <Icon size={26} aria-hidden />
      </span>
      {title && <p className="font-semibold">{title}</p>}
      <p className="max-w-sm text-sm text-muted">{text}</p>
      {phase !== undefined && <Badge>{t('common.comingIn', { phase })}</Badge>}
    </GlassCard>
  )
}

export function Badge({ children }: { children: ReactNode }) {
  return (
    <span className="rounded-full bg-accent/15 px-3 py-1 text-xs font-medium text-lavender ring-1 ring-accent/25">
      {children}
    </span>
  )
}
