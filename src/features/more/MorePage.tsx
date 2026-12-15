import {
  CalendarCheck,
  Gift,
  CalendarClock,
  CheckCircle2,
  Download,
  Languages,
  Minus,
  Palette,
  Plus,
  ShieldCheck,
  Shapes,
  WalletCards,
} from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { setSetting, useSetting } from '../../shared/db/settings'
import { ListRow } from '../../shared/ui/Field'
import { DataSection } from '../backup/DataSection'
import { SecuritySection } from '../security/SecuritySection'
import { RemindersSection } from '../reminders/RemindersSection'
import { RatesSection } from '../rates/RatesSection'
import type { LucideIcon } from 'lucide-react'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { DiagnosticsSection } from './DiagnosticsSection'
import { usePrefs, type Language, type ThemeMode } from '../../shared/prefs/store'
import { isStandalone, useInstallPrompt } from '../../shared/pwa/install'
import { usePersistState } from '../../shared/pwa/storage'
import { GlassCard, SectionTitle } from '../../shared/ui/GlassCard'
import { Page } from '../../shared/ui/Page'
import { Segmented } from '../../shared/ui/Segmented'
import { Switch } from '../../shared/ui/Switch'

function Row({
  icon: Icon,
  title,
  hint,
  children,
}: {
  icon?: LucideIcon
  title: string
  hint?: ReactNode
  children?: ReactNode
}) {
  return (
    <div className="flex items-center gap-3 py-2">
      {Icon && (
        <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-accent/15 text-lavender">
          <Icon size={19} aria-hidden />
        </span>
      )}
      <div className="min-w-0 flex-1">
        <p className="font-medium">{title}</p>
        {hint && <p className="text-sm text-muted">{hint}</p>}
      </div>
      {children}
    </div>
  )
}

const pillButton =
  'min-h-11 shrink-0 rounded-full bg-accent px-4 text-sm font-semibold text-accent-contrast'

export function MorePage() {
  const { t } = useTranslation()
  const { theme, setTheme, language, setLanguage, glass, setGlass } = usePrefs()
  const [persist, requestPersist] = usePersistState()
  const { canInstall, install } = useInstallPrompt()
  const installed = isStandalone()
  const navigate = useNavigate()
  const startDay = useSetting('period.startDay')
  const stepDay = (d: number) =>
    void setSetting('period.startDay', Math.min(28, Math.max(1, startDay + d)))
  const navIcon = (Icon: LucideIcon) => (
    <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-accent/15 text-lavender">
      <Icon size={19} aria-hidden />
    </span>
  )

  const persistHint =
    persist === 'persisted'
      ? t('more.storagePersisted')
      : persist === 'unsupported'
        ? t('more.storageUnsupported')
        : t('more.storageNotPersisted')

  return (
    <Page title={t('more.title')}>
      <div className="grid gap-5 lg:grid-cols-2 [&>*]:min-w-0">
        <section>
          <SectionTitle>{t('more.finance')}</SectionTitle>
          <GlassCard padded={false} className="p-2">
            <ListRow
              icon={navIcon(WalletCards)}
              title={t('accounts.title')}
              subtitle={t('more.accountsHint')}
              onClick={() => navigate('/accounts')}
            />
            <ListRow
              icon={navIcon(CalendarCheck)}
              title={t('payments.title')}
              subtitle={t('more.paymentsHint')}
              onClick={() => navigate('/payments')}
            />
            <ListRow
              icon={navIcon(Gift)}
              title={t('wishlist.title')}
              subtitle={t('more.wishlistHint')}
              onClick={() => navigate('/wishlist')}
            />
            <ListRow
              icon={navIcon(Shapes)}
              title={t('categories.title')}
              subtitle={t('more.categoriesHint')}
              onClick={() => navigate('/categories')}
            />
            <div className="flex min-h-14 items-center gap-3 px-2 py-2">
              {navIcon(CalendarClock)}
              <div className="min-w-0 flex-1">
                <p className="font-medium">{t('more.periodStart')}</p>
                <p className="text-sm text-muted">{t('more.periodHint')}</p>
              </div>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  aria-label="-1"
                  onClick={() => stepDay(-1)}
                  className="grid size-10 place-items-center rounded-full bg-surface-2 ring-1 ring-line disabled:opacity-30"
                  disabled={startDay <= 1}
                >
                  <Minus size={16} />
                </button>
                <span className="tabular w-8 text-center font-semibold">{startDay}</span>
                <button
                  type="button"
                  aria-label="+1"
                  onClick={() => stepDay(1)}
                  className="grid size-10 place-items-center rounded-full bg-surface-2 ring-1 ring-line disabled:opacity-30"
                  disabled={startDay >= 28}
                >
                  <Plus size={16} />
                </button>
              </div>
            </div>
          </GlassCard>
        </section>

        <RatesSection />

        <DataSection />

        <RemindersSection />

        <SecuritySection />

        <section>
          <SectionTitle>{t('more.appearance')}</SectionTitle>
          <GlassCard className="flex flex-col gap-3">
            <Row icon={Palette} title={t('more.theme')} />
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
            <div className="h-px bg-line" />
            <Row title={t('more.glass')} hint={t('more.glassHint')}>
              <Switch checked={glass} onChange={setGlass} label={t('more.glass')} />
            </Row>
          </GlassCard>
        </section>

        <section>
          <SectionTitle>{t('more.language')}</SectionTitle>
          <GlassCard className="flex flex-col gap-3">
            <Row icon={Languages} title={t('more.language')} />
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
          </GlassCard>
        </section>

        <section>
          <SectionTitle>{t('more.data')}</SectionTitle>
          <GlassCard className="flex flex-col gap-2">
            <Row icon={ShieldCheck} title={t('more.storage')} hint={persistHint}>
              {persist === 'persisted' ? (
                <CheckCircle2 className="text-income" size={24} aria-hidden />
              ) : persist === 'not-persisted' ? (
                <button type="button" className={pillButton} onClick={() => void requestPersist()}>
                  {t('more.storageProtect')}
                </button>
              ) : null}
            </Row>
            <p className="px-1 text-sm text-muted">{t('more.storageNote')}</p>
          </GlassCard>
        </section>

        <section>
          <SectionTitle>{t('more.install')}</SectionTitle>
          <GlassCard>
            <Row
              icon={Download}
              title={installed ? t('more.installed') : t('more.install')}
              hint={
                installed ? undefined : canInstall ? t('more.installHint') : t('more.installManual')
              }
            >
              {installed ? (
                <CheckCircle2 className="text-income" size={24} aria-hidden />
              ) : canInstall ? (
                <button type="button" className={pillButton} onClick={() => void install()}>
                  {t('more.installButton')}
                </button>
              ) : null}
            </Row>
          </GlassCard>
        </section>

        <DiagnosticsSection />
      </div>
    </Page>
  )
}
