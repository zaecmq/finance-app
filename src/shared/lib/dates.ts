import { format, isToday, isYesterday, startOfDay } from 'date-fns'
import { enUS, ru, uk, type Locale } from 'date-fns/locale'

const LOCALES: Record<string, Locale> = { uk, ru, en: enUS }

export const dfLocale = (lang: string): Locale => LOCALES[lang] ?? uk

/** yyyy-MM-dd for <input type="date"> */
export const toDateInput = (ms: number) => format(ms, 'yyyy-MM-dd')

/**
 * Turn a picked day into a timestamp. Keeps the original time when the day did not change,
 * uses "now" for today, otherwise the current time of day on that date.
 */
export function composeDate(day: string, previous?: number): number {
  const [y, m, d] = day.split('-').map(Number)
  if (!y || !m || !d) return previous ?? Date.now()
  if (previous && toDateInput(previous) === day) return previous
  const now = new Date()
  if (toDateInput(now.getTime()) === day) return now.getTime()
  return new Date(y, m - 1, d, now.getHours(), now.getMinutes()).getTime()
}

/** "Сьогодні" / "Вчора" / "12 груд." */
export function shortDayLabel(
  ms: number,
  lang: string,
  words: { today: string; yesterday: string },
): string {
  if (isToday(ms)) return words.today
  if (isYesterday(ms)) return words.yesterday
  return format(ms, 'd MMM', { locale: dfLocale(lang) })
}

/** Header for a day group in the list: "Сьогодні", "Вчора", "понеділок, 14 грудня". */
export function dayHeader(
  ms: number,
  lang: string,
  words: { today: string; yesterday: string },
): string {
  if (isToday(ms)) return words.today
  if (isYesterday(ms)) return words.yesterday
  const sameYear = new Date(ms).getFullYear() === new Date().getFullYear()
  return format(ms, sameYear ? 'EEEE, d MMMM' : 'EEEE, d MMMM yyyy', { locale: dfLocale(lang) })
}

export const dayKey = (ms: number) => startOfDay(ms).getTime()
