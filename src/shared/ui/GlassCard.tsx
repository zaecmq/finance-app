import type { HTMLAttributes, ReactNode } from 'react'

interface Props extends HTMLAttributes<HTMLDivElement> {
  strong?: boolean
  padded?: boolean
  children: ReactNode
}

/** Frosted-glass surface: the main building block of every screen. */
export function GlassCard({ strong, padded = true, className = '', children, ...rest }: Props) {
  return (
    <div
      className={`${strong ? 'glass-strong' : 'glass'} rounded-3xl ${padded ? 'p-4 sm:p-5' : ''} ${className}`}
      {...rest}
    >
      {children}
    </div>
  )
}

export function SectionTitle({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="mb-3 flex items-center justify-between px-1">
      <h2 className="text-[15px] font-semibold tracking-tight text-text">{children}</h2>
      {action}
    </div>
  )
}
