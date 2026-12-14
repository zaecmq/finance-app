import { Check } from 'lucide-react'
import { COLORS, ICONS, ICON_NAMES } from '../icons/registry'
import { haptic } from '../lib/haptic'

export function ColorPicker({
  value,
  onChange,
  label,
}: {
  value: string
  onChange: (c: string) => void
  label: string
}) {
  return (
    <div role="radiogroup" aria-label={label} className="flex flex-wrap gap-2">
      {COLORS.map((c) => (
        <button
          key={c}
          type="button"
          role="radio"
          aria-checked={value === c}
          aria-label={c}
          onClick={() => {
            haptic(5)
            onChange(c)
          }}
          className="grid size-11 place-items-center rounded-full ring-offset-2 ring-offset-[var(--surface)] transition-transform hover:scale-105"
          style={{ background: c, boxShadow: value === c ? `0 0 0 2px var(--text)` : undefined }}
        >
          {value === c && <Check size={18} className="text-white" aria-hidden />}
        </button>
      ))}
    </div>
  )
}

export function IconPicker({
  value,
  color,
  onChange,
  label,
}: {
  value: string
  color: string
  onChange: (i: string) => void
  label: string
}) {
  return (
    <div role="radiogroup" aria-label={label} className="grid grid-cols-7 gap-1.5 sm:grid-cols-9">
      {ICON_NAMES.map((name) => {
        const Icon = ICONS[name]
        const active = value === name
        return (
          <button
            key={name}
            type="button"
            role="radio"
            aria-checked={active}
            aria-label={name}
            onClick={() => {
              haptic(5)
              onChange(name)
            }}
            className={`grid aspect-square min-h-11 place-items-center rounded-xl transition-colors ${
              active ? '' : 'text-muted hover:bg-surface-2'
            }`}
            style={
              active
                ? { background: `color-mix(in srgb, ${color} 25%, transparent)`, color }
                : undefined
            }
          >
            <Icon size={20} aria-hidden />
          </button>
        )
      })}
    </div>
  )
}
