import { format } from 'date-fns'
import { Bell, BellOff, Send } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { setSetting, useSetting } from '../../shared/db/settings'
import { dfLocale } from '../../shared/lib/dates'
import { Chip, Label, PrimaryButton, TextField } from '../../shared/ui/Field'
import { GlassCard, SectionTitle } from '../../shared/ui/GlassCard'
import { Switch } from '../../shared/ui/Switch'
import { toast } from '../../shared/ui/Toast'
import type { ReminderPrefs } from './types'
import { notificationsSupported, registerBackgroundCheck, showNotification } from './useReminders'

type Kind = 'recurring' | 'loans' | 'debts' | 'savings' | 'fop' | 'daily'
const KINDS: Kind[] = ['recurring', 'loans', 'debts', 'savings', 'fop', 'daily']

/** More → Reminders: what to remind about and when, with honest limits of a PWA. */
export function RemindersSection({ bare }: { bare?: boolean } = {}) {
  const { t, i18n } = useTranslation()
  const enabled = useSetting('reminders.enabled')
  const prefs = useSetting('reminders.prefs')
  const queue = useSetting('reminders.queue')
  const supported = notificationsSupported()
  const [perm, setPerm] = useState<NotificationPermission | 'unsupported'>(() =>
    supported ? Notification.permission : 'unsupported',
  )
  const [bg, setBg] = useState<'on' | 'unavailable' | null>(null)
  const [now] = useState(() => Date.now())
  const fopOn = useSetting('fop').enabled

  useEffect(() => {
    if (enabled && perm === 'granted') void registerBackgroundCheck().then(setBg)
  }, [enabled, perm])

  const setPrefs = (p: Partial<ReminderPrefs>) =>
    void setSetting('reminders.prefs', { ...prefs, ...p })

  const toggle = async (on: boolean) => {
    if (!on) return void setSetting('reminders.enabled', false)
    if (!supported) return toast(t('reminders.unsupported'))
    const p =
      Notification.permission === 'default'
        ? await Notification.requestPermission()
        : Notification.permission
    setPerm(p)
    if (p !== 'granted') return toast(t('reminders.denied'))
    await setSetting('reminders.enabled', true)
    toast(t('reminders.enabledToast'))
  }

  const next = queue.filter((r) => r.at >= now).slice(0, 3)

  return (
    <section>
      {!bare && <SectionTitle>{t('reminders.title')}</SectionTitle>}
      <GlassCard className="flex flex-col gap-4">
        <div className="flex items-center gap-3">
          <span
            className={`grid size-11 place-items-center rounded-2xl ${enabled ? 'bg-accent/20 text-lavender' : 'bg-surface-2 text-muted'}`}
          >
            {enabled ? <Bell size={20} /> : <BellOff size={20} />}
          </span>
          <div className="min-w-0 flex-1">
            <p className="font-medium">{t('reminders.notifications')}</p>
            <p className="text-sm text-muted">
              {perm === 'denied'
                ? t('reminders.deniedShort')
                : enabled
                  ? bg === 'on'
                    ? t('reminders.bgOn')
                    : t('reminders.whenOpen')
                  : t('reminders.off')}
            </p>
          </div>
          <Switch
            checked={enabled}
            onChange={(v) => void toggle(v)}
            label={t('reminders.notifications')}
          />
        </div>

        {enabled && (
          <>
            <div className="flex flex-col gap-1">
              {KINDS.filter((k) => k !== 'fop' || fopOn).map((k) => (
                <div key={k} className="flex min-h-12 items-center gap-3">
                  <span className="min-w-0 flex-1 text-sm">{t(`reminders.kinds.${k}`)}</span>
                  <Switch
                    checked={prefs[k] ?? true}
                    onChange={(v) => setPrefs({ [k]: v })}
                    label={t(`reminders.kinds.${k}`)}
                  />
                </div>
              ))}
            </div>
            {prefs.daily && (
              <TextField
                label={t('reminders.dailyTime')}
                type="time"
                value={prefs.dailyTime}
                onChange={(e) => e.target.value && setPrefs({ dailyTime: e.target.value })}
              />
            )}
            <div>
              <Label>{t('reminders.when')}</Label>
              <div className="flex flex-wrap gap-2">
                {[0, 1, 2, 3].map((n) => (
                  <Chip
                    key={n}
                    active={prefs.daysBefore === n}
                    onClick={() => setPrefs({ daysBefore: n })}
                  >
                    {n === 0 ? t('reminders.sameDay') : t('reminders.before', { count: n })}
                  </Chip>
                ))}
              </div>
            </div>
            {next.length > 0 && (
              <div>
                <Label>{t('reminders.next')}</Label>
                <ul className="flex flex-col gap-1.5 text-sm">
                  {next.map((r) => (
                    <li key={r.id} className="flex gap-3">
                      <span className="tabular w-24 shrink-0 text-muted">
                        {format(r.at, 'd MMM, HH:mm', { locale: dfLocale(i18n.language) })}
                      </span>
                      <span className="min-w-0 flex-1 truncate">{r.title}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            <PrimaryButton
              tone="ghost"
              onClick={() =>
                void showNotification(t('reminders.testTitle'), t('reminders.testBody'), 'test')
              }
            >
              <Send size={18} />
              {t('reminders.test')}
            </PrimaryButton>
          </>
        )}
        <p className="text-xs text-muted">{t('reminders.limits')}</p>
      </GlassCard>
    </section>
  )
}
