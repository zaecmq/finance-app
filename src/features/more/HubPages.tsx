import { useLiveQuery } from 'dexie-react-hooks'
import { CandlestickChart, Landmark, LineChart, Wallet, type LucideIcon } from 'lucide-react'
import { formatDistanceToNow } from 'date-fns'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router-dom'
import { db } from '../../shared/db/db'
import { useSetting } from '../../shared/db/settings'
import { dfLocale } from '../../shared/lib/dates'
import { ListRow } from '../../shared/ui/Field'
import { GlassCard, SectionTitle } from '../../shared/ui/GlassCard'
import { Money } from '../../shared/ui/Money'
import { Page } from '../../shared/ui/Page'
import { formatFloat } from '../../shared/ui/Ticker'
import { FinnhubCard } from '../bingx/FinnhubCard'
import type { ExchangeHolding } from '../savings/types'
import { CHAIN_META } from '../wallets/chains'
import { TON_COLOR } from '../ton/api'

export const hubIcon = (Icon: LucideIcon, color: string) => (
  <span
    className="grid size-10 shrink-0 place-items-center rounded-xl"
    style={{ background: `color-mix(in oklab, ${color} 22%, transparent)`, color }}
  >
    <Icon size={19} aria-hidden />
  </span>
)

/** the synced exchange accounts and wallets in Savings */
export function useSyncedHoldings(): ExchangeHolding[] {
  return (
    useLiveQuery(
      async () =>
        (await db.holdings.toArray()).filter(
          (h) => h.kind === 'exchange' && !h.deletedAt,
        ) as ExchangeHolding[],
      [],
    ) ?? []
  )
}

const Status = ({ children, ok }: { children: React.ReactNode; ok?: boolean }) => (
  <span className={`shrink-0 text-right text-xs ${ok ? 'text-income' : 'text-muted'}`}>
    {children}
  </span>
)

/** Ще → Біржі й ринки: exchanges and wallets (BingX, Tonkeeper, more later), share prices, charts. */
export function ExchangesPage() {
  const { t, i18n } = useTranslation()
  const lang = i18n.language
  const navigate = useNavigate()
  const synced = useSyncedHoldings()
  const bingx = synced.find((h) => h.exchange === 'bingx')
  const wallets = synced.filter((h) => h.exchange === 'ton')
  const others = synced.filter((h) => h.exchange === 'wallet')
  const usd = (cents: number) => <Money>{formatFloat(cents, 'USD', lang, 0)}</Money>

  return (
    <Page title={t('hub.exchanges')} back="/more">
      <div className="mx-auto flex w-full max-w-2xl flex-col gap-6">
        <section className="flex flex-col gap-2">
          <SectionTitle>{t('hub.exchangesAndWallets')}</SectionTitle>
          <GlassCard padded={false} className="p-2">
            <ListRow
              icon={hubIcon(CandlestickChart, '#2DD4BF')}
              title="BingX"
              subtitle={t('more.bingxHint')}
              right={
                bingx ? (
                  <Status ok>{usd(bingx.value)}</Status>
                ) : (
                  <Status>{t('hub.notConnected')}</Status>
                )
              }
              onClick={() => navigate('/bingx')}
            />
            <ListRow
              icon={hubIcon(Wallet, TON_COLOR)}
              title="Tonkeeper"
              subtitle={t('more.tonHint')}
              right={
                wallets.length ? (
                  <Status ok>{usd(wallets.reduce((s, w) => s + w.value, 0))}</Status>
                ) : (
                  <Status>{t('hub.notConnected')}</Status>
                )
              }
              onClick={() => navigate('/ton')}
            />
            <ListRow
              icon={hubIcon(Wallet, CHAIN_META.evm.color)}
              title={t('wallets.title')}
              subtitle={t('wallets.hint')}
              right={
                others.length ? (
                  <Status ok>{usd(others.reduce((s, w) => s + w.value, 0))}</Status>
                ) : (
                  <Status>{t('hub.notConnected')}</Status>
                )
              }
              onClick={() => navigate('/wallets')}
            />
          </GlassCard>
          <p className="px-1 text-xs text-muted">{t('hub.moreExchanges')}</p>
        </section>

        <FinnhubCard />

        <section className="flex flex-col gap-2">
          <SectionTitle>{t('markets.title')}</SectionTitle>
          <GlassCard padded={false} className="p-2">
            <ListRow
              icon={hubIcon(LineChart, '#60A5FA')}
              title={t('markets.title')}
              subtitle={t('more.marketsHint')}
              onClick={() => navigate('/markets')}
            />
          </GlassCard>
        </section>
      </div>
    </Page>
  )
}

/** Ще → Банки: bank connections (Monobank now; others when they give access). */
export function BanksPage() {
  const { t, i18n } = useTranslation()
  const navigate = useNavigate()
  const hasToken = !!useSetting('secrets')['mono.token']
  const client = useSetting('mono.client')

  return (
    <Page title={t('hub.banks')} back="/more">
      <div className="mx-auto flex w-full max-w-2xl flex-col gap-6">
        <GlassCard padded={false} className="p-2">
          <ListRow
            icon={hubIcon(Landmark, '#A1A1AA')}
            title="Monobank"
            subtitle={
              hasToken && client
                ? t('hub.monoSynced', {
                    name: client.name,
                    ago: formatDistanceToNow(client.fetchedAt, {
                      addSuffix: true,
                      locale: dfLocale(i18n.language),
                    }),
                  })
                : t('mono.hint')
            }
            right={hasToken ? <Status ok>✓</Status> : <Status>{t('hub.notConnected')}</Status>}
            onClick={() => navigate('/monobank')}
          />
        </GlassCard>
        <p className="px-1 text-xs leading-relaxed text-muted">{t('hub.otherBanks')}</p>
      </div>
    </Page>
  )
}
