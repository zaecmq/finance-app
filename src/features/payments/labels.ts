import type { TFunction } from 'i18next'
import type { Freq } from './types'

/** "щомісяця" / "кожні 2 міс." */
export function everyLabel(t: TFunction, freq: Freq, every: number): string {
  return every <= 1 ? t(`recurring.every.${freq}`) : t(`recurring.everyN.${freq}`, { count: every })
}
