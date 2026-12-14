import { motion } from 'motion/react'
import type { LucideIcon } from 'lucide-react'
import { haptic } from '../lib/haptic'

type Tone = 'expense' | 'income' | 'accent'

const toneClass: Record<Tone, string> = {
  expense: 'text-expense',
  income: 'text-income',
  accent: 'text-lavender',
}

interface Props {
  icon: LucideIcon
  label: string
  tone?: Tone
  onClick?: () => void
}

/** Big round glass button with a caption (Tonkeeper-style actions). */
export function RoundAction({ icon: Icon, label, tone = 'accent', onClick }: Props) {
  return (
    <button
      type="button"
      onClick={() => {
        haptic()
        onClick?.()
      }}
      className="group flex w-20 flex-col items-center gap-2 outline-none"
    >
      <motion.span
        whileTap={{ scale: 0.9 }}
        whileHover={{ y: -2 }}
        transition={{ type: 'spring', stiffness: 500, damping: 30 }}
        className={`glass-strong grid size-16 place-items-center rounded-full ${toneClass[tone]} group-focus-visible:ring-2 group-focus-visible:ring-accent-soft`}
      >
        <Icon size={26} strokeWidth={2.2} aria-hidden />
      </motion.span>
      <span className="text-[13px] font-medium text-text">{label}</span>
    </button>
  )
}
