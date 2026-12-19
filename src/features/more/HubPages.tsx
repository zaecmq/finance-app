import { useLiveQuery } from 'dexie-react-hooks'
import { CandlestickChart, Landmark, LineChart, Plus, Wallet, type LucideIcon } from 'lucide-react'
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
import { isWalletHolding, type ExchangeHolding } from '../savings/types'
import { EXCHANGE_IDS, EXCHANGES } from '../exchanges/meta'
import { shortAddress } from '../ton/api'
import { walletMeta } from '../wallets/WalletsPage'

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

/** Ще → Біржі й ринки: exchanges (BingX; OKX, Binance, WhiteBIT next) and wallets in two lists, share prices, charts. */
export function ExchangesPage() {
  const { t, i18n } = useTranslation()
  const lang = i18n.language
  const navigate = useNavigate()
  const synced = useSyncedHoldings()
  const bingx = synced.find((h) => h.exchange === 'bingx')
  const wallets = synced
    .filter((h) => isWalletHolding(h) && !h.archived)
    .sort((a, b) => b.value - a.value)
  const usd = (cents: number) => <Money>{formatFloat(cents, 'USD', lang, 0)}</Money>

  return (
    <Page title={t('hub.exchanges')} back="/more">
      <div className="mx-auto flex w-full max-w-2xl flex-col gap-6">
        <section className="flex flex-col gap-2">
          <SectionTitle>{t('hub.exchangesList')}</SectionTitle>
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
            {EXCHANGE_IDS.map((id) => {
              const h = synced.find((x) => x.exchange === id)
              return (
                <ListRow
                  key={id}
                  icon={hubIcon(CandlestickChart, EXCHANGES[id].color)}
                  title={EXCHANGES[id].name}
                  subtitle={t('exch.hint')}
                  right={
                    h ? (
                      <Status ok={!h.error}>{usd(h.value)}</Status>
                    ) : (
                      <Status>{t('hub.notConnected')}</Status>
                    )
                  }
                  onClick={() => navigate(`/exchange/${id}`)}
                />
              )
            })}
          </GlassCard>
        </section>

        <section className="flex flex-col gap-2">
          <SectionTitle>{t('hub.walletsList')}</SectionTitle>
          <GlassCard padded={false} className="p-2">
            {wallets.map((w) => (
              <ListRow
                key={w.id}
                icon={hubIcon(Wallet, walletMeta(w).color)}
                title={w.name}
                subtitle={
                  w.name === walletMeta(w).label
                    ? shortAddress(w.address ?? '')
                    : `${walletMeta(w).label} · ${shortAddress(w.address ?? '')}`
                }
                right={<Status ok={!w.error}>{usd(w.value)}</Status>}
                onClick={() => navigate('/wallets')}
              />
            ))}
            <ListRow
              icon={hubIcon(Plus, '#A78BFA')}
              title={t('hub.addWallet')}
              subtitle={t('hub.addWalletHint')}
              onClick={() => navigate('/wallets')}
            />
          </GlassCard>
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
