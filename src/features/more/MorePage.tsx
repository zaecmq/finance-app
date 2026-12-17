import {
  BadgePercent,
  Briefcase,
  CalendarCheck,
  CandlestickChart,
  LineChart,
  MessageCircleHeart,
  Coins,
  Gift,
  Landmark,
  Settings,
  Shapes,
  Wallet,
  WalletCards,
  type LucideIcon,
} from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router-dom'
import { APP_PHASE, APP_VERSION } from '../../shared/config'
import { ListRow } from '../../shared/ui/Field'
import { GlassCard, SectionTitle } from '../../shared/ui/GlassCard'
import { Page } from '../../shared/ui/Page'
import { useMoneySummary } from '../settings/SettingsPage'
import { useAssistant } from '../assistant/AssistantSheet'
import { usePrefs } from '../../shared/prefs/store'
import { useSetting } from '../../shared/db/settings'

/** "More": the other money sections + a single way into Settings. */
export function MorePage() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const moneySummary = useMoneySummary()
  const assistantRow = usePrefs((s) => s.assistant && !s.homeHare)
  const showAssistant = useAssistant((s) => s.show)
  const fopOn = useSetting('fop').enabled
  const icon = (Icon: LucideIcon, color: string) => (
    <span
      className="grid size-10 shrink-0 place-items-center rounded-xl"
      style={{ background: `color-mix(in oklab, ${color} 22%, transparent)`, color }}
    >
      <Icon size={19} aria-hidden />
    </span>
  )

  return (
    <Page
      title={t('more.title')}
      action={
        <button
          type="button"
          aria-label={t('settings.title')}
          onClick={() => navigate('/settings')}
          className="glass grid size-12 place-items-center rounded-2xl text-lavender"
        >
          <Settings size={22} />
        </button>
      }
    >
      <div className="mx-auto flex w-full max-w-2xl flex-col gap-5">
        <section>
          <SectionTitle>{t('more.finance')}</SectionTitle>
          <GlassCard padded={false} className="p-2">
            <ListRow
              icon={icon(WalletCards, '#A78BFA')}
              title={t('accounts.title')}
              subtitle={t('more.accountsHint')}
              onClick={() => navigate('/accounts')}
            />
            <ListRow
              icon={icon(CalendarCheck, '#38BDF8')}
              title={t('payments.title')}
              subtitle={t('more.paymentsHint')}
              onClick={() => navigate('/payments')}
            />
            <ListRow
              icon={icon(Gift, '#F472B6')}
              title={t('wishlist.title')}
              subtitle={t('more.wishlistHint')}
              onClick={() => navigate('/wishlist')}
            />
            <ListRow
              icon={icon(Shapes, '#F59E0B')}
              title={t('categories.title')}
              subtitle={t('more.categoriesHint')}
              onClick={() => navigate('/categories')}
            />
            <ListRow
              icon={icon(Landmark, '#A1A1AA')}
              title="Monobank"
              subtitle={t('mono.hint')}
              onClick={() => navigate('/monobank')}
            />
            <ListRow
              icon={icon(BadgePercent, '#F59E0B')}
              title={t('cashback.title')}
              subtitle={t('more.cashbackHint')}
              onClick={() => navigate('/cashback')}
            />
            <ListRow
              icon={icon(Briefcase, '#0EA5E9')}
              title={t('fop.title')}
              subtitle={fopOn ? t('more.fopHint') : t('more.fopHintOff')}
              onClick={() => navigate('/fop')}
            />
            <ListRow
              icon={icon(CandlestickChart, '#2DD4BF')}
              title={t('bingx.title')}
              subtitle={t('more.bingxHint')}
              onClick={() => navigate('/bingx')}
            />
            <ListRow
              icon={icon(Wallet, '#0098EA')}
              title={t('ton.title')}
              subtitle={t('more.tonHint')}
              onClick={() => navigate('/ton')}
            />
            <ListRow
              icon={icon(LineChart, '#60A5FA')}
              title={t('markets.title')}
              subtitle={t('more.marketsHint')}
              onClick={() => navigate('/markets')}
            />
            <ListRow
              icon={icon(Coins, '#22C55E')}
              title={t('settings.money')}
              subtitle={moneySummary}
              onClick={() => navigate('/money')}
            />
            {/* the hare is hidden on Home → the assistant opens from here */}
            {assistantRow && (
              <ListRow
                icon={icon(MessageCircleHeart, '#F472B6')}
                title={t('more.assistant')}
                subtitle={t('more.assistantHint')}
                onClick={() => showAssistant()}
              />
            )}
          </GlassCard>
        </section>

        <section>
          <SectionTitle>{t('more.app')}</SectionTitle>
          <GlassCard padded={false} className="p-2">
            <ListRow
              icon={icon(Settings, '#94A3B8')}
              title={t('settings.title')}
              subtitle={t('settings.hint')}
              onClick={() => navigate('/settings')}
            />
          </GlassCard>
        </section>

        <p className="text-center text-xs text-muted">
          {t('more.version', { version: APP_VERSION, phase: APP_PHASE })}
        </p>
      </div>
    </Page>
  )
}
