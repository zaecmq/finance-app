import type { ReactNode } from 'react'
import { usePrefs } from '../prefs/store'

/** What a hidden sum looks like (tap on the balance hides / shows all sums). */
export const MASK = '∗∗∗∗'

/** A sum on screen: replaced by stars while amounts are hidden. */
export function Money({ children, className }: { children: ReactNode; className?: string }) {
  const hide = usePrefs((s) => s.hideAmounts)
  return <span className={className}>{hide ? MASK : children}</span>
}

/** For text that is a plain string (sentences, toasts, aria labels). */
export const maskText = (hide: boolean, text: string) => (hide ? MASK : text)
