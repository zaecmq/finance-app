import { Delete } from 'lucide-react'
import { useEffect } from 'react'
import { haptic } from '../../shared/lib/haptic'

const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', ',', '0', 'del'] as const

/** Apply one key to the typed amount string ("1234,5"). Max 2 decimals, max 10 digits. */
export function applyKey(value: string, key: string, decimals = 2): string {
  if (key === 'del') return value.slice(0, -1)
  if (key === ',') {
    if (decimals === 0 || value.includes(',')) return value
    return value === '' ? '0,' : value + ','
  }
  if (!/^\d$/.test(key)) return value
  const [whole, frac] = value.split(',')
  if (frac !== undefined && frac.length >= decimals) return value
  if (frac === undefined && whole.replace(/^0+/, '').length >= 10) return value
  if (value === '0') return key
  return value + key
}

/** "1234567,5" → "1 234 567,5" for display */
export function prettyAmount(value: string): string {
  if (!value) return '0'
  const [whole, frac] = value.split(',')
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ' ')
  return frac !== undefined ? `${grouped},${frac}` : grouped
}

/** Big on-screen keypad (works with the physical keyboard too). */
export function AmountPad({
  value,
  onChange,
  decimals = 2,
  enabled = true,
}: {
  value: string
  onChange: (v: string) => void
  decimals?: number
  enabled?: boolean
}) {
  useEffect(() => {
    if (!enabled) return
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement
      if (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA') return
      let key: string | null = null
      if (/^\d$/.test(e.key)) key = e.key
      else if (e.key === ',' || e.key === '.') key = ','
      else if (e.key === 'Backspace') key = 'del'
      if (key) {
        e.preventDefault()
        onChange(applyKey(value, key, decimals))
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [value, onChange, decimals, enabled])

  return (
    <div className="grid grid-cols-3 gap-2">
      {KEYS.map((k) => (
        <button
          key={k}
          type="button"
          aria-label={k === 'del' ? 'Backspace' : k}
          onClick={() => {
            haptic(6)
            onChange(applyKey(value, k, decimals))
          }}
          onContextMenu={(e) => {
            if (k === 'del') {
              e.preventDefault()
              onChange('')
            }
          }}
          className="tabular grid h-12 touch-none place-items-center rounded-2xl bg-surface-2/70 text-2xl font-medium ring-1 ring-line transition-colors select-none active:bg-accent/25"
        >
          {k === 'del' ? <Delete size={24} aria-hidden /> : k}
        </button>
      ))}
    </div>
  )
}
