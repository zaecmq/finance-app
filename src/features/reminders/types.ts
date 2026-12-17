/** Kept free of imports: the settings store depends on these types. */

export interface ReminderItem {
  /** stable id: the same event never notifies twice */
  id: string
  /** when to show (ms) */
  at: number
  title: string
  body: string
  /** hash route to open on tap */
  url: string
}

export interface ReminderPrefs {
  recurring: boolean
  loans: boolean
  debts: boolean
  savings: boolean
  /** sole trader's taxes and declarations (only when ФОП is on) */
  fop: boolean
  daily: boolean
  /** 0 = on the day, 1 = a day before… */
  daysBefore: number
  /** "21:00" */
  dailyTime: string
}

export const DEFAULT_REMINDER_PREFS: ReminderPrefs = {
  recurring: true,
  loans: true,
  debts: true,
  savings: true,
  fop: true,
  daily: false,
  daysBefore: 1,
  dailyTime: '21:00',
}
