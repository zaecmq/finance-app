import { addDays, format, isSameDay, startOfDay } from 'date-fns'
import type { Transaction } from '../../shared/db/types'
import { formatMoney } from '../../shared/lib/money'
import { loanState, occurrence } from '../payments/calc'
import type { Debt, Loan, Recurring } from '../payments/types'
import type { PayoutEvent } from '../savings/calc'
import type { ReminderItem, ReminderPrefs } from './types'

export { DEFAULT_REMINDER_PREFS, type ReminderItem, type ReminderPrefs } from './types'

/**
 * Reminders are computed by the app (in the user's language) and stored as a queue in the
 * database. Whoever runs next — the open app or the service worker in the background —
 * shows the ones whose time has come and marks them as shown.
 */
/** Translations the builder needs (passed in, so this file stays pure). */
export interface ReminderTexts {
  payment: (name: string, amount: string, when: string) => { title: string; body: string }
  income: (name: string, amount: string, when: string) => { title: string; body: string }
  loan: (name: string, amount: string, when: string) => { title: string; body: string }
  debtOut: (person: string, amount: string, when: string) => { title: string; body: string }
  debtIn: (person: string, amount: string, when: string) => { title: string; body: string }
  payout: (name: string, amount: string, when: string) => { title: string; body: string }
  maturity: (name: string, amount: string, when: string) => { title: string; body: string }
  daily: () => { title: string; body: string }
  today: string
  tomorrow: string
  inDays: (n: number) => string
}

const HORIZON_DAYS = 14
const NOTIFY_HOUR = 9

export function buildReminders(p: {
  prefs: ReminderPrefs
  texts: ReminderTexts
  lang: string
  recurring: Recurring[]
  loans: Loan[]
  debts: Debt[]
  /** savings events with the holding name */
  payouts: (PayoutEvent & { name: string })[]
  /** to skip today's "write down your spending" when something is already written */
  txs: Pick<Transaction, 'date' | 'deletedAt'>[]
  /** sole trader: unpaid taxes and declarations ahead (texts made by the caller) */
  fop?: { id: string; date: number; title: string; body: (when: string) => string }[]
  now?: number
}): ReminderItem[] {
  const now = p.now ?? Date.now()
  const today = startOfDay(now).getTime()
  const until = addDays(today, HORIZON_DAYS).getTime()
  const out: ReminderItem[] = []
  const m = (v: number, cur: string) =>
    formatMoney(v, cur, { lang: p.lang, compactZeroFraction: true })
  const when = (date: number) => {
    const d = Math.round((startOfDay(date).getTime() - today) / 86_400_000)
    return d <= 0 ? p.texts.today : d === 1 ? p.texts.tomorrow : p.texts.inDays(d)
  }
  /** notify at 9:00 `daysBefore` days ahead (never before now − 2 days: old ones are dropped) */
  const notifyAt = (date: number) => {
    const day = startOfDay(addDays(date, -p.prefs.daysBefore))
    day.setHours(NOTIFY_HOUR, 0, 0, 0)
    return day.getTime()
  }
  const push = (id: string, date: number, t: { title: string; body: string }, url: string) => {
    const at = notifyAt(date)
    if (date < today - 2 * 86_400_000 || at > until) return
    out.push({ id, at, ...t, url })
  }

  if (p.prefs.recurring)
    for (const r of p.recurring) {
      if (r.deletedAt || !r.active || r.auto) continue
      for (let k = r.done; k < r.done + 60; k++) {
        const date = occurrence(r, k)
        if (date > until || (r.endDate && date > r.endDate)) break
        const f = r.type === 'income' ? p.texts.income : p.texts.payment
        push(
          `rec:${r.id}:${format(date, 'yyyy-MM-dd')}`,
          date,
          f(r.name, m(r.amount, r.currency), when(date)),
          '#/payments',
        )
      }
    }

  if (p.prefs.loans)
    for (const l of p.loans) {
      if (l.deletedAt || l.closedAt) continue
      const paid = new Set(l.paid.map((x) => x.n))
      for (const row of loanState(l, now).schedule) {
        if (paid.has(row.n) || row.date > until) continue
        push(
          `loan:${l.id}:${row.n}`,
          row.date,
          p.texts.loan(l.name, m(row.payment, l.currency), when(row.date)),
          '#/payments?tab=loans',
        )
      }
    }

  if (p.prefs.debts)
    for (const d of p.debts) {
      if (d.deletedAt || d.closedAt || !d.dueDate) continue
      const left = d.amount - d.payments.reduce((s, x) => s + x.amount, 0)
      const f = d.direction === 'i_owe' ? p.texts.debtOut : p.texts.debtIn
      push(
        `debt:${d.id}:${format(d.dueDate, 'yyyy-MM-dd')}`,
        d.dueDate,
        f(d.person, m(left, d.currency), when(d.dueDate)),
        '#/payments?tab=debts',
      )
    }

  if (p.prefs.savings)
    for (const e of p.payouts) {
      if (e.kind === 'capitalization' || e.date < today) continue
      const f =
        e.kind === 'principal' || e.kind === 'redemption' ? p.texts.maturity : p.texts.payout
      push(
        `sav:${e.holdingId}:${e.kind}:${format(e.date, 'yyyy-MM-dd')}`,
        e.date,
        f(e.name, m(e.amount, e.currency), when(e.date)),
        '#/savings',
      )
    }

  if (p.prefs.fop !== false)
    for (const f of p.fop ?? [])
      if (f.date >= today)
        push(`fop:${f.id}`, f.date, { title: f.title, body: f.body(when(f.date)) }, '#/fop')

  if (p.prefs.daily) {
    const [hh, mm] = p.prefs.dailyTime.split(':').map(Number)
    const wroteToday = p.txs.some((t) => !t.deletedAt && isSameDay(t.date, now))
    for (let i = 0; i < 7; i++) {
      const day = addDays(today, i)
      if (i === 0 && wroteToday) continue
      day.setHours(hh ?? 21, mm ?? 0, 0, 0)
      if (day.getTime() < now - 60_000 && i === 0) continue
      out.push({
        id: `daily:${format(day, 'yyyy-MM-dd')}`,
        at: day.getTime(),
        ...p.texts.daily(),
        url: '#/',
      })
    }
  }

  return out.sort((a, b) => a.at - b.at)
}

/** Items to show right now: time has come, not shown yet, not older than 2 days. */
export function dueReminders(
  queue: ReminderItem[],
  shown: string[],
  now = Date.now(),
): ReminderItem[] {
  const seen = new Set(shown)
  return queue.filter((r) => r.at <= now && r.at > now - 2 * 86_400_000 && !seen.has(r.id))
}
