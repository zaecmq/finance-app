import { useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useTransactions } from '../../shared/data/hooks'
import { setSetting, useSetting } from '../../shared/db/settings'
import { useDebts, useLoans, useRecurring } from '../payments/hooks'
import { useHoldingStates } from '../savings/hooks'
import { buildReminders, dueReminders, type ReminderTexts } from './build'

const SYNC_TAG = 'fin-reminders'

export const notificationsSupported = () =>
  typeof window !== 'undefined' && 'Notification' in window && 'serviceWorker' in navigator

/** Translated texts for the queue. */
export function useReminderTexts(): ReminderTexts {
  const { t } = useTranslation()
  return useMemo(() => {
    const pair = (title: string, body: string) => ({ title, body })
    return {
      payment: (name, amount, when) =>
        pair(t('reminders.n.payment', { name }), t('reminders.n.paymentBody', { amount, when })),
      income: (name, amount, when) =>
        pair(t('reminders.n.income', { name }), t('reminders.n.incomeBody', { amount, when })),
      loan: (name, amount, when) =>
        pair(t('reminders.n.loan', { name }), t('reminders.n.paymentBody', { amount, when })),
      debtOut: (person, amount, when) =>
        pair(t('reminders.n.debtOut', { person }), t('reminders.n.debtOutBody', { amount, when })),
      debtIn: (person, amount, when) =>
        pair(t('reminders.n.debtIn', { person }), t('reminders.n.debtInBody', { amount, when })),
      payout: (name, amount, when) =>
        pair(t('reminders.n.payout', { name }), t('reminders.n.incomeBody', { amount, when })),
      maturity: (name, amount, when) =>
        pair(t('reminders.n.maturity', { name }), t('reminders.n.incomeBody', { amount, when })),
      daily: () => pair(t('reminders.n.daily'), t('reminders.n.dailyBody')),
      today: t('dates.today').toLowerCase(),
      tomorrow: t('reminders.tomorrow'),
      inDays: (n) => t('reminders.inDays', { count: n }),
    }
  }, [t])
}

/** Ask the browser to wake the service worker now and then (Android Chrome, installed app). */
export async function registerBackgroundCheck(): Promise<'on' | 'unavailable'> {
  try {
    const reg = await navigator.serviceWorker?.ready
    const ps = (
      reg as ServiceWorkerRegistration & {
        periodicSync?: { register: (tag: string, o: object) => Promise<void> }
      }
    )?.periodicSync
    if (!reg || !ps) return 'unavailable'
    const perm = await navigator.permissions
      .query({ name: 'periodic-background-sync' as PermissionName })
      .catch(() => null)
    if (perm && perm.state !== 'granted') return 'unavailable'
    await ps.register(SYNC_TAG, { minInterval: 6 * 60 * 60 * 1000 })
    return 'on'
  } catch {
    return 'unavailable'
  }
}

export async function showNotification(title: string, body: string, tag: string, url = '#/') {
  const reg = await navigator.serviceWorker?.ready
  if (reg)
    await reg.showNotification(title, {
      body,
      tag,
      icon: 'pwa-192x192.png',
      badge: 'pwa-64x64.png',
      data: { url },
    })
  else new Notification(title, { body, tag })
}

/**
 * Keeps the reminder queue up to date with the data and shows due reminders while the app
 * is open (the service worker does the same in the background where the browser allows).
 */
export function useReminders(): void {
  const { i18n } = useTranslation()
  const enabled = useSetting('reminders.enabled')
  const prefs = useSetting('reminders.prefs')
  const shown = useSetting('reminders.shown')
  const queue = useSetting('reminders.queue')
  const texts = useReminderTexts()
  const recurring = useRecurring()
  const loans = useLoans()
  const debts = useDebts()
  const txs = useTransactions()
  const [now] = useState(() => Date.now())
  const { items } = useHoldingStates(now)

  const built = useMemo(() => {
    if (!enabled) return []
    return buildReminders({
      prefs,
      texts,
      lang: i18n.language,
      recurring,
      loans,
      debts,
      payouts: items
        .filter((x) => !x.holding.archived && !x.holding.deletedAt)
        .flatMap(({ holding, state }) => state.events.map((e) => ({ ...e, name: holding.name }))),
      txs,
    })
  }, [enabled, prefs, texts, i18n.language, recurring, loans, debts, items, txs])

  // save the queue when it changes (debounced: typing in forms shouldn't hammer the DB)
  const json = JSON.stringify(built)
  useEffect(() => {
    if (json === JSON.stringify(queue)) return
    const id = setTimeout(() => void setSetting('reminders.queue', JSON.parse(json)), 1500)
    return () => clearTimeout(id)
  }, [json, queue])

  // show due ones while the app is open
  const shownRef = useRef(shown)
  useEffect(() => {
    shownRef.current = shown
  }, [shown])
  useEffect(() => {
    if (!enabled || !notificationsSupported()) return
    const check = async () => {
      if (Notification.permission !== 'granted' || document.visibilityState === 'hidden') return
      const due = dueReminders(queue, shownRef.current)
      if (!due.length) return
      for (const r of due) await showNotification(r.title, r.body, r.id, r.url)
      const next = [...shownRef.current, ...due.map((r) => r.id)].slice(-300)
      shownRef.current = next
      await setSetting('reminders.shown', next)
    }
    void check()
    void registerBackgroundCheck()
    const timer = setInterval(() => void check(), 60_000)
    const onVis = () => void check()
    document.addEventListener('visibilitychange', onVis)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', onVis)
    }
  }, [enabled, queue])
}
