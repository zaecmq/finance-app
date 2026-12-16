import type { ReactNode } from 'react'

/** What a hidden sum looks like inside a sentence or a toast (where it cannot be blurred). */
export const MASK = '••••'

/**
 * A sum on screen. While amounts are hidden (tap on the balance) it stays in place but
 * is blurred like frosted glass — see `html.amounts-hidden .money` in index.css.
 */
export function Money({ children, className }: { children: ReactNode; className?: string }) {
  return <span className={className ? `money ${className}` : 'money'}>{children}</span>
}

/** For text that is a plain string (sentences, toasts, aria labels). */
export const maskText = (hide: boolean, text: string) => (hide ? MASK : text)
