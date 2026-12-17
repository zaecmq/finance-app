import { dfLocale } from '../../shared/lib/dates'
import { periodContaining } from '../../shared/lib/period'
import { format } from 'date-fns'
import {
  Bell,
  CalendarClock,
  CheckCircle2,
  ChevronRight,
  DatabaseBackup,
  Download,
  Info,
  Languages,
  Lock,
  Minus,
  Palette,
  Plus,
  Sparkles,
  ShieldCheck,
  type LucideIcon,
} from 'lucide-react'
import { useEffect, useState, type ReactNode } from 'react'
import { offlineVoiceStatus, speechSupported } from '../voice/useSpeech'
import { VoiceLangPicker } from '../voice/VoiceLang'
import { AiSection } from '../ai/AiSection'
import { useTranslation } from 'react-i18next'
import { LookSection } from './LookSection'
import { CharacterSection } from '../chibi/CharacterSection'
import { Navigate, useNavigate, useParams } from 'react-router-dom'
import { setSetting, useSetting } from '../../shared/db/settings'
import { APP_PHASE, APP_VERSION } from '../../shared/config'
import { usePrefs, useVoiceLang, type Language, type ThemeMode } from '../../shared/prefs/store'
import { isStandalone, useInstallPrompt } from '../../shared/pwa/install'
import { usePersistState } from '../../shared/pwa/storage'
import { GlassCard, SectionTitle } from '../../shared/ui/GlassCard'
import { Page } from '../../shared/ui/Page'
import { Segmented } from '../../shared/ui/Segmented'
import { Switch } from '../../shared/ui/Switch'
import { DataSection } from '../backup/DataSection'
import { DiagnosticsSection } from '../more/DiagnosticsSection'
import { DisplayCurrencies } from '../rates/DisplayCurrencies'
import { RatesSection } from '../rates/RatesSection'
import { RemindersSection } from '../reminders/RemindersSection'
import { SecuritySection } from '../security/SecuritySection'

type SectionId = 'appearance' | 'ai' | 'reminders' | 'security' | 'data' | 'about'

const META: Record<SectionId, { icon: LucideIcon; color: string }> = {
  appearance: { icon: Palette, color: '#A78BFA' },
  ai: { icon: Sparkles, color: '#C084FC' },
  reminders: { icon: Bell, color: '#F472B6' },
  security: { icon: Lock, color: '#22C55E' },
  data: { icon: DatabaseBackup, color: '#38BDF8' },
  about: { icon: Info, color: '#94A3B8' },
}

/** Coloured square icon like in phone settings. */
function Badge({ icon: Icon, color }: { icon: LucideIcon; color: string }) {
  return (
    <span
      className="grid size-10 shrink-0 place-items-center rounded-xl"
      style={{ background: `color-mix(in oklab, ${color} 22%, transparent)`, color }}
    >
      <Icon size={19} aria-hidden />
    </span>
  )
}

function NavRow({ id, title, value }: { id: SectionId; title: string; value?: ReactNode }) {
  const navigate = useNavigate()
  return (
    <button
      type="button"
      onClick={() => navigate(`/settings/${id}`)}
      className="flex min-h-16 w-full items-center gap-3 rounded-2xl px-2 py-2 text-left transition-colors hover:bg-surface-2/50 active:bg-surface-2/70"
    >
      <Badge {...META[id]} />
      <span className="min-w-0 flex-1">
        <span className="block font-medium">{title}</span>
        {value && <span className="block truncate text-sm text-muted">{value}</span>}
      </span>
      <ChevronRight size={18} className="shrink-0 text-muted" aria-hidden />
    </button>
  )
}

/** Settings: a short list of groups; each opens its own screen. */
export function SettingsPage() {
  const { section } = useParams<{ section?: SectionId }>()
  // "Currencies & budget" moved to More
  if ((section as string) === 'money') return <Navigate to="/money" replace />
  if (section)
    return section in META ? <SettingsSection id={section} /> : <Navigate to="/settings" replace />
  return <SettingsHub />
}

function SettingsHub() {
  const { t } = useTranslation()
  const { theme, language, glass } = usePrefs()
  const reminders = useSetting('reminders.enabled')
  const pin = useSetting('security.pin')
  const aiOn = !!useSetting('secrets')['ai.gemini']
  const lastBackup = useSetting('backup.lastExportAt')
  const themeName = {
    dark: t('more.themeDark'),
    light: t('more.themeLight'),
    system: t('more.themeSystem'),
  }[theme]
  const langName = { uk: 'Українська', en: 'English', ru: 'Русский' }[language]

  return (
    <Page title={t('settings.title')} back="/more">
      <div className="mx-auto flex w-full max-w-2xl flex-col gap-5">
        <section>
          <SectionTitle>{t('settings.general')}</SectionTitle>
          <GlassCard padded={false} className="p-2">
            <NavRow
              id="appearance"
              title={t('settings.appearance')}
              value={[
                themeName,
                langName,
                glass ? t('settings.glassOn') : t('settings.glassOff'),
              ].join(' · ')}
            />
            <NavRow
              id="ai"
              title={t('ai.title')}
              value={aiOn ? t('settings.on') : t('settings.off')}
            />
          </GlassCard>
        </section>
        <section>
          <SectionTitle>{t('settings.protection')}</SectionTitle>
          <GlassCard padded={false} className="p-2">
            <NavRow
              id="reminders"
              title={t('reminders.title')}
              value={reminders ? t('settings.on') : t('settings.off')}
            />
            <NavRow
              id="security"
              title={t('security.pin')}
              value={pin ? t('settings.on') : t('settings.off')}
            />
            <NavRow
              id="data"
              title={t('settings.data')}
              value={
                lastBackup
                  ? t('settings.lastBackup', {
                      date: new Date(lastBackup).toLocaleDateString(language),
                    })
                  : t('settings.noBackup')
              }
            />
          </GlassCard>
        </section>
        <section>
          <GlassCard padded={false} className="p-2">
            <NavRow
              id="about"
              title={t('settings.about')}
              value={t('more.version', { version: APP_VERSION, phase: APP_PHASE })}
            />
          </GlassCard>
        </section>
      </div>
    </Page>
  )
}

function SettingsSection({ id }: { id: SectionId }) {
  const { t } = useTranslation()
  const title = {
    appearance: t('settings.appearance'),
    ai: t('ai.title'),
    reminders: t('reminders.title'),
    security: t('security.pin'),
    data: t('settings.data'),
    about: t('settings.about'),
  }[id]
  return (
    <Page title={title} back="/settings">
      <div className="mx-auto flex w-full max-w-2xl flex-col gap-5">
        {id === 'appearance' && (
          <>
            <Appearance />
            <CharacterSection />
            <VoiceOffline />
          </>
        )}
        {id === 'ai' && <AiSection />}
        {id === 'reminders' && <RemindersSection bare />}
        {id === 'security' && <SecuritySection bare />}
        {id === 'data' && (
          <>
            <DataSection bare />
            <Storage />
          </>
        )}
        {id === 'about' && (
          <>
            <Install />
            <DiagnosticsSection bare />
          </>
        )}
      </div>
    </Page>
  )
}

function Row({
  icon,
  color,
  title,
  hint,
  children,
}: {
  icon: LucideIcon
  color: string
  title: string
  hint?: ReactNode
  children?: ReactNode
}) {
  return (
    <div className="flex items-center gap-3">
      <Badge icon={icon} color={color} />
      <div className="min-w-0 flex-1">
        <p className="font-medium">{title}</p>
        {hint && <p className="text-sm text-muted">{hint}</p>}
      </div>
      {children}
    </div>
  )
}

function Appearance() {
  const { t } = useTranslation()
  const { theme, setTheme, language, setLanguage, glass, setGlass } = usePrefs()
  return (
    <GlassCard className="flex flex-col gap-4">
      <Row icon={Palette} color="#A78BFA" title={t('more.theme')} />
      <Segmented<ThemeMode>
        ariaLabel={t('more.theme')}
        value={theme}
        onChange={setTheme}
        options={[
          { value: 'dark', label: t('more.themeDark') },
          { value: 'light', label: t('more.themeLight') },
          { value: 'system', label: t('more.themeSystem') },
        ]}
      />
      <LookSection />
      <div className="h-px bg-line" />
      <Row icon={Languages} color="#38BDF8" title={t('more.language')} />
      <Segmented<Language>
        ariaLabel={t('more.language')}
        value={language}
        onChange={setLanguage}
        options={[
          { value: 'uk', label: 'Українська' },
          { value: 'en', label: 'English' },
          { value: 'ru', label: 'Русский' },
        ]}
      />
      <div className="h-px bg-line" />
      <Row icon={ShieldCheck} color="#94A3B8" title={t('more.glass')} hint={t('more.glassHint')}>
        <Switch checked={glass} onChange={setGlass} label={t('more.glass')} />
      </Row>
    </GlassCard>
  )
}

/** Voice input: which language it listens for, and can it work without the internet here. */
function VoiceOffline() {
  const { t } = useTranslation()
  const lang = useVoiceLang()
  const [status, setStatus] = useState<string>('checking')
  useEffect(() => {
    if (!speechSupported()) {
      setStatus('none')
      return
    }
    let alive = true
    setStatus('checking')
    void offlineVoiceStatus(lang).then((s) => alive && setStatus(s))
    return () => {
      alive = false
    }
  }, [lang])
  if (status === 'none') return null
  return (
    <GlassCard className="flex flex-col gap-3">
      <VoiceLangPicker full />
      <div className="flex flex-col gap-1">
        <p className="font-medium">{t('voice.offlineTitle')}</p>
        <p className="text-sm text-muted">
          {t(`voice.offline_${status}` as 'voice.offline_available')}
        </p>
      </div>
    </GlassCard>
  )
}

/** Currencies & budget (rates source, display currency, month start) — opened from More. */
export function MoneyPage() {
  const { t } = useTranslation()
  return (
    <Page title={t('settings.money')} back="/more">
      <div className="mx-auto flex w-full max-w-2xl flex-col gap-5">
        <DisplayCurrencies />
        <RatesSection bare />
        <PeriodStart />
      </div>
    </Page>
  )
}

/** One-line summary for the row in More. */
export function useMoneySummary() {
  const { t } = useTranslation()
  const currencies = usePrefs((s) => s.displayCurrencies)
  const source = useSetting('rates.source')
  const startDay = useSetting('period.startDay')
  return [
    currencies.join('/'),
    source === 'mono' ? 'Monobank' : t('settings.nbu'),
    t('settings.monthFrom', { day: startDay }),
  ].join(' · ')
}

function PeriodStart() {
  const { t, i18n } = useTranslation()
  const startDay = useSetting('period.startDay')
  const [today] = useState(() => new Date())
  const period = periodContaining(today, startDay)
  const locale = dfLocale(i18n.language)
  const range =
    `${format(period.start, 'd MMM', { locale })} – ${format(period.end.getTime() - 86_400_000, 'd MMM', { locale })}`.replace(
      /\./g,
      '',
    )
  const step = (d: number) =>
    void setSetting('period.startDay', Math.min(28, Math.max(1, startDay + d)))
  const btn =
    'grid size-10 place-items-center rounded-full bg-surface-2 ring-1 ring-line disabled:opacity-30'
  return (
    <GlassCard>
      <Row
        icon={CalendarClock}
        color="#F59E0B"
        title={t('more.periodStart')}
        hint={t('more.periodHint')}
      >
        <div className="flex items-center gap-1">
          <button
            type="button"
            aria-label="-1"
            onClick={() => step(-1)}
            className={btn}
            disabled={startDay <= 1}
          >
            <Minus size={16} />
          </button>
          <span className="tabular w-8 text-center font-semibold">{startDay}</span>
          <button
            type="button"
            aria-label="+1"
            onClick={() => step(1)}
            className={btn}
            disabled={startDay >= 28}
          >
            <Plus size={16} />
          </button>
        </div>
      </Row>
      <p className="mt-3 text-sm leading-relaxed text-muted">
        {t('more.periodExplain', { range })}
      </p>
    </GlassCard>
  )
}

const pill =
  'min-h-11 shrink-0 rounded-full bg-accent px-4 text-sm font-semibold text-accent-contrast'

function Storage() {
  const { t } = useTranslation()
  const [persist, requestPersist] = usePersistState()
  const hint =
    persist === 'persisted'
      ? t('more.storagePersisted')
      : persist === 'unsupported'
        ? t('more.storageUnsupported')
        : t('more.storageNotPersisted')
  return (
    <GlassCard className="flex flex-col gap-3">
      <Row icon={ShieldCheck} color="#22C55E" title={t('more.storage')} hint={hint}>
        {persist === 'persisted' ? (
          <CheckCircle2 className="text-income" size={24} aria-hidden />
        ) : persist === 'not-persisted' ? (
          <button type="button" className={pill} onClick={() => void requestPersist()}>
            {t('more.storageProtect')}
          </button>
        ) : null}
      </Row>
      <p className="text-sm text-muted">{t('more.storageNote')}</p>
    </GlassCard>
  )
}

function Install() {
  const { t } = useTranslation()
  const { canInstall, install } = useInstallPrompt()
  const installed = isStandalone()
  return (
    <GlassCard>
      <Row
        icon={Download}
        color="#A78BFA"
        title={installed ? t('more.installed') : t('more.install')}
        hint={installed ? undefined : canInstall ? t('more.installHint') : t('more.installManual')}
      >
        {installed ? (
          <CheckCircle2 className="text-income" size={24} aria-hidden />
        ) : canInstall ? (
          <button type="button" className={pill} onClick={() => void install()}>
            {t('more.installButton')}
          </button>
        ) : null}
      </Row>
    </GlassCard>
  )
}
