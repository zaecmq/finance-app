import { motion } from 'motion/react'
import { haptic } from '../lib/haptic'

interface Props {
  checked: boolean
  onChange: (v: boolean) => void
  label: string
}

export function Switch({ checked, onChange, label }: Props) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => {
        haptic(5)
        onChange(!checked)
      }}
      className={`relative h-8 w-[52px] shrink-0 rounded-full transition-colors ${
        checked ? 'bg-accent' : 'bg-surface-2 ring-1 ring-line'
      }`}
    >
      <motion.span
        layout
        transition={{ type: 'spring', stiffness: 600, damping: 35 }}
        className={`absolute top-1 size-6 rounded-full bg-white shadow ${checked ? 'right-1' : 'left-1'}`}
      />
    </button>
  )
}
