import { Delete } from 'lucide-react'
import { motion, useAnimationControls } from 'motion/react'
import { useEffect } from 'react'
import { useTranslation } from 'react-i18next'
import { haptic } from '../../shared/lib/haptic'

/**
 * PIN dots + big digit keys. With `exact` the PIN is submitted as soon as it has that many
 * digits; otherwise (new PIN, 4–6 digits) a "Done" key appears.
 */
export function PinPad({
  value,
  onChange,
  onSubmit,
  exact,
  error,
  disabled,
}: {
  value: string
  onChange: (v: string) => void
  onSubmit: (v: string) => void
  /** known PIN length: submit automatically */
  exact?: number
  /** changes (e.g. a counter) to play the "wrong" shake */
  error?: number
  disabled?: boolean
}) {
  const { t } = useTranslation()
  const shake = useAnimationControls()
  const max = exact ?? 6

  useEffect(() => {
    if (!error) return
    haptic([30, 40, 30])
    void shake.start({ x: [0, -14, 14, -10, 10, -4, 0], transition: { duration: 0.4 } })
  }, [error, shake])

  const press = (d: string) => {
    if (disabled || value.length >= max) return
    haptic(5)
    const next = value + d
    onChange(next)
    if (exact && next.length === exact) onSubmit(next)
  }
  const back = () => {
    if (disabled) return
    haptic(5)
    onChange(value.slice(0, -1))
  }

  // physical keyboard on a computer
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (/^\d$/.test(e.key)) press(e.key)
      else if (e.key === 'Backspace') back()
      else if (e.key === 'Enter' && !exact && value.length >= 4) onSubmit(value)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  const key =
    'grid h-16 place-items-center rounded-full text-[28px] font-medium tabular transition-colors active:bg-surface-2 hover:bg-surface-2/60 disabled:opacity-40'
  const dots = exact ?? Math.max(4, value.length)

  return (
    <div className="mx-auto flex w-full max-w-[300px] flex-col items-center gap-7">
      <motion.div animate={shake} className="flex h-5 items-center gap-4" aria-live="polite">
        {Array.from({ length: dots }, (_, i) => (
          <span
            key={i}
            className={`size-3.5 rounded-full transition-colors ${i < value.length ? 'bg-lavender' : 'ring-2 ring-line ring-inset'}`}
          />
        ))}
      </motion.div>
      <div className="grid w-full grid-cols-3 gap-x-6 gap-y-3">
        {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((d) => (
          <button
            key={d}
            type="button"
            className={key}
            onClick={() => press(d)}
            disabled={disabled}
          >
            {d}
          </button>
        ))}
        {!exact && value.length >= 4 ? (
          <button
            type="button"
            className="grid h-16 place-items-center rounded-full text-base font-semibold text-lavender hover:bg-surface-2/60"
            onClick={() => onSubmit(value)}
          >
            {t('common.done')}
          </button>
        ) : (
          <span />
        )}
        <button type="button" className={key} onClick={() => press('0')} disabled={disabled}>
          0
        </button>
        <button
          type="button"
          aria-label={t('security.erase')}
          className={`${key} text-muted`}
          onClick={back}
          disabled={disabled || !value}
        >
          <Delete size={26} />
        </button>
      </div>
    </div>
  )
}
