import { motion } from 'motion/react'
import { useState } from 'react'
import { haptic } from '../lib/haptic'

interface Option<T extends string> {
  value: T
  label: string
}

interface Props<T extends string> {
  options: Option<T>[]
  value: T
  onChange: (v: T) => void
  ariaLabel: string
  size?: 'sm' | 'md'
}

/** iOS-like segmented control with a sliding glass "pill". */
export function Segmented<T extends string>({
  options,
  value,
  onChange,
  ariaLabel,
  size = 'md',
}: Props<T>) {
  // a fresh id per mounted control: useId() repeats for controls at the same place on different
  // pages, and the shared layout animation then made the highlight "fly" between pages
  const [id] = useState(() => Math.random().toString(36).slice(2))
  return (
    <div
      role="radiogroup"
      aria-label={ariaLabel}
      className="flex rounded-full bg-surface-2/70 p-1 ring-1 ring-line"
    >
      {options.map((o) => {
        const active = o.value === value
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => {
              haptic(5)
              onChange(o.value)
            }}
            className={`relative flex-1 rounded-full font-medium whitespace-nowrap transition-colors ${
              size === 'sm' ? 'min-h-8 px-3 text-xs' : 'min-h-10 px-3 text-sm'
            } ${active ? 'text-accent-contrast' : 'text-muted hover:text-text'}`}
          >
            {active && (
              <motion.span
                layoutId={`seg-${id}`}
                className="absolute inset-0 rounded-full bg-accent shadow-[0_4px_14px_-4px_var(--accent)]"
                transition={{ type: 'spring', stiffness: 500, damping: 38 }}
              />
            )}
            <span className="relative">{o.label}</span>
          </button>
        )
      })}
    </div>
  )
}
