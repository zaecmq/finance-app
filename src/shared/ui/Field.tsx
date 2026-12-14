import type { LucideIcon } from 'lucide-react'
import { ChevronRight } from 'lucide-react'
import { createElement, type InputHTMLAttributes, type ReactNode } from 'react'
import { iconFor } from '../icons/registry'
import { haptic } from '../lib/haptic'

export function Label({ children }: { children: ReactNode }) {
  return <p className="mb-1.5 px-1 text-[13px] font-medium text-muted">{children}</p>
}

export function TextField({
  label,
  className = '',
  ...rest
}: InputHTMLAttributes<HTMLInputElement> & { label?: string }) {
  return (
    <label className="block">
      {label && <Label>{label}</Label>}
      <input
        className={`min-h-12 w-full rounded-2xl bg-surface-2/80 px-4 text-[15px] text-text ring-1 ring-line outline-none placeholder:text-muted/70 focus:ring-2 focus:ring-accent-soft ${className}`}
        {...rest}
      />
    </label>
  )
}

export function Chip({
  active,
  onClick,
  children,
  color,
}: {
  active?: boolean
  onClick?: () => void
  children: ReactNode
  color?: string
}) {
  return (
    <button
      type="button"
      onClick={() => {
        haptic(5)
        onClick?.()
      }}
      aria-pressed={active}
      className={`inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-full px-3.5 text-sm font-medium ring-1 transition-colors ${
        active
          ? 'bg-accent text-accent-contrast ring-accent'
          : 'bg-surface-2/70 text-text ring-line hover:bg-surface-2'
      }`}
    >
      {color && <span className="size-2.5 rounded-full" style={{ background: color }} />}
      {children}
    </button>
  )
}

/** Coloured rounded square with an icon (categories, accounts). */
export function IconBadge({
  icon,
  color,
  size = 44,
}: {
  icon: string | LucideIcon
  color: string
  size?: number
}) {
  const iconComponent = typeof icon === 'string' ? iconFor(icon) : icon
  return (
    <span
      className="grid shrink-0 place-items-center rounded-2xl"
      style={{
        width: size,
        height: size,
        background: `color-mix(in srgb, ${color} 22%, transparent)`,
        color,
      }}
    >
      {createElement(iconComponent, { size: Math.round(size * 0.48), 'aria-hidden': true })}
    </span>
  )
}

export function ListRow({
  icon,
  title,
  subtitle,
  right,
  onClick,
  chevron = true,
}: {
  icon?: ReactNode
  title: ReactNode
  subtitle?: ReactNode
  right?: ReactNode
  onClick?: () => void
  chevron?: boolean
}) {
  const content = (
    <>
      {icon}
      <span className="min-w-0 flex-1 text-left">
        <span className="block truncate font-medium">{title}</span>
        {subtitle && <span className="line-clamp-2 block text-sm text-muted">{subtitle}</span>}
      </span>
      {right}
      {onClick && chevron && <ChevronRight size={18} className="shrink-0 text-muted" aria-hidden />}
    </>
  )
  return onClick ? (
    <button
      type="button"
      onClick={onClick}
      className="flex min-h-14 w-full items-center gap-3 rounded-2xl px-2 py-2 transition-colors hover:bg-surface-2/50"
    >
      {content}
    </button>
  ) : (
    <div className="flex min-h-14 items-center gap-3 px-2 py-2">{content}</div>
  )
}

export function PrimaryButton({
  children,
  onClick,
  disabled,
  tone = 'accent',
  type = 'button',
}: {
  children: ReactNode
  onClick?: () => void
  disabled?: boolean
  tone?: 'accent' | 'danger' | 'ghost'
  type?: 'button' | 'submit'
}) {
  const tones = {
    accent: 'bg-accent text-accent-contrast shadow-[0_10px_30px_-12px_var(--accent)]',
    danger: 'bg-expense/15 text-expense ring-1 ring-expense/30',
    ghost: 'bg-surface-2/70 text-text ring-1 ring-line',
  }
  return (
    <button
      type={type}
      disabled={disabled}
      onClick={() => {
        haptic()
        onClick?.()
      }}
      className={`flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl px-4 font-semibold transition-opacity disabled:opacity-40 ${tones[tone]}`}
    >
      {children}
    </button>
  )
}
