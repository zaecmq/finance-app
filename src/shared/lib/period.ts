import { addMonths, differenceInCalendarDays, startOfDay } from 'date-fns'

export interface Period {
  start: Date
  /** exclusive */
  end: Date
}

/**
 * Financial period that contains `now`. With startDay = 1 it's the calendar month;
 * with e.g. 10 it runs from the 10th to the 9th of the next month.
 */
export function periodContaining(now: Date, startDay = 1): Period {
  const day = Math.min(Math.max(Math.round(startDay), 1), 28)
  let start = new Date(now.getFullYear(), now.getMonth(), day)
  if (now.getDate() < day) start = addMonths(start, -1)
  return { start, end: addMonths(start, 1) }
}

export function previousPeriod(p: Period): Period {
  return { start: addMonths(p.start, -1), end: p.start }
}

/** Days of the period that have already started (at least 1). */
export function daysElapsed(p: Period, now: Date): number {
  const last = now < p.end ? now : new Date(p.end.getTime() - 1)
  return Math.max(1, differenceInCalendarDays(startOfDay(last), p.start) + 1)
}

export const inPeriod = (ts: number, p: Period) => ts >= p.start.getTime() && ts < p.end.getTime()
