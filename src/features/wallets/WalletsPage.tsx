import { useLiveQuery } from 'dexie-react-hooks'
import { formatDistanceToNow } from 'date-fns'
import { CheckCircle2, KeyRound, Plus, RefreshCw, Trash2, Wallet } from 'lucide-react'
import { useState } from 'react'
import type { TFunction } from 'i18next'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router-dom'
import { useSetting } from '../../shared/db/settings'
import { dfLocale } from '../../shared/lib/dates'
import { IconBadge, ListRow, PrimaryButton, TextField } from '../../shared/ui/Field'
import { GlassCard, SectionTitle } from '../../shared/ui/GlassCard'
import { Money } from '../../shared/ui/Money'
import { Page } from '../../shared/ui/Page'
import { formatFloat } from '../../shared/ui/Ticker'
import { toast } from '../../shared/ui/Toast'
import type { ExchangeHolding } from '../savings/types'
import { saveSecret } from '../security/secrets'
import { isTonAddress, shortAddress, TON_COLOR, TonError } from '../ton/api'
import { addTonWallet, syncTon, tonHoldings, useTonSync } from '../ton/sync'
import { tonErrorText } from '../ton/TonPage'
import { CHAIN_META, detectChain, EVM_NETS, type ChainKind } from './chains'
import { WalletError } from './net'
import { addAddressWallet, addressWallets, syncAddressWallet, useWalletSync } from './sync'
import { DisconnectButton } from './DisconnectButton'

/** the message for a wallet error */
export function walletErrorText(t: TFunction, e: unknown): string {
  if (e instanceof WalletError && e.message === 'already added') return t('wallets.already')
  return t(`wallets.err_${e instanceof WalletError ? e.kind : 'other'}` as 'wallets.err_other')
}

/** the icon colour and label of a wallet (TON ones included) */
export const walletMeta = (h: ExchangeHolding) =>
  h.exchange === 'ton'
    ? { label: 'Tonkeeper', color: TON_COLOR, hint: 'TON, USDT, NOT…' }
    : CHAIN_META[(h.chain ?? 'evm') as ChainKind]

/** every wallet read by its address: TON (Tonkeeper) and the others */
export async function allWallets(): Promise<ExchangeHolding[]> {
  return [...(await tonHoldings()), ...(await addressWallets())].sort((a, b) => a.order - b.order)
}

/** "partial: Base, Polygon" → a readable line */
export function walletErrorLine(t: TFunction, error: string): string {
  return error.startsWith('partial: ')
    ? t('wallets.partial', { list: error.slice(9) })
    : `${t('bingx.lastError')}: ${error}`
}

/**
 * Ще → Біржі й ринки → Гаманці: wallets by their public address — Tonkeeper (TON),
 * MetaMask and other Ethereum-type wallets (6 networks at once), Tron, Bitcoin, Solana.
 */
export function WalletsPage() {
  const { t, i18n } = useTranslation()
  const lang = i18n.language
  const navigate = useNavigate()
  const wallets = useLiveQuery(() => allWallets(), []) ?? []
  const addrRunning = useWalletSync((s) => s.running)
  const tonRunning = useTonSync((s) => s.running)
  const running = { ...addrRunning, ...tonRunning }
  const hasTronKey = !!useSetting('secrets')['trongrid.key']
  const [address, setAddress] = useState('')
  const [name, setName] = useState('')
  const [key, setKey] = useState('')
  const [busy, setBusy] = useState(false)

  const chain = detectChain(address)
  const ton = !chain && isTonAddress(address)
  const add = async () => {
    if (!chain && !ton) return
    setBusy(true)
    try {
      if (ton) {
        if (wallets.some((w) => w.address === address.trim()))
          throw new WalletError('already added', 'other')
        await addTonWallet(address, name)
      } else await addAddressWallet(address, name)
      setAddress('')
      setName('')
      toast(t('wallets.added'))
    } catch (e) {
      toast(e instanceof TonError ? tonErrorText(t, e) : walletErrorText(t, e), 'error')
    } finally {
      setBusy(false)
    }
  }
  const refresh = (w: ExchangeHolding) =>
    (w.exchange === 'ton' ? syncTon(w) : syncAddressWallet(w))
      .then(() => toast(t('ton.synced')))
      .catch((e) =>
        toast(e instanceof TonError ? tonErrorText(t, e) : walletErrorText(t, e), 'error'),
      )

  const paste = async () => {
    try {
      setAddress((await navigator.clipboard.readText()).trim())
    } catch {
      /* no clipboard access — typing works too */
    }
  }

  return (
    <Page title={t('wallets.title')} back="/exchanges">
      <div className="mx-auto flex w-full max-w-2xl flex-col gap-6">
        <GlassCard className="flex flex-col gap-3">
          <p className="text-sm leading-relaxed text-muted">{t('wallets.intro')}</p>
          <div className="grid grid-cols-2 gap-2">
            {[
              { label: 'Tonkeeper', color: TON_COLOR, hint: 'TON, USDT, NOT…' },
              ...(Object.keys(CHAIN_META) as ChainKind[]).map((k) => CHAIN_META[k]),
            ].map((m) => (
              <div
                key={m.label}
                className="flex items-center gap-2 rounded-2xl bg-surface-2/50 p-2"
              >
                <IconBadge icon={Wallet} color={m.color} size={32} />
                <span className="min-w-0">
                  <span className="block truncate text-sm font-medium">{m.label}</span>
                  <span className="block truncate text-[11px] text-muted">{m.hint}</span>
                </span>
              </div>
            ))}
          </div>
        </GlassCard>

        {wallets.length > 0 && (
          <section className="flex flex-col gap-2">
            <SectionTitle>{t('ton.wallets')}</SectionTitle>
            {wallets.map((w) => (
              <GlassCard key={w.id} className="flex items-center gap-3">
                <IconBadge icon={Wallet} color={walletMeta(w).color} size={40} />
                <button
                  type="button"
                  onClick={() => navigate('/savings')}
                  className="min-w-0 flex-1 text-left"
                >
                  <span className="block truncate font-semibold">{w.name}</span>
                  <span className="block truncate text-xs text-muted">
                    {shortAddress(w.address ?? '')} ·{' '}
                    {formatDistanceToNow(w.syncedAt, { addSuffix: true, locale: dfLocale(lang) })}
                  </span>
                  {w.error && (
                    <span className="block text-xs text-expense">
                      {walletErrorLine(t, w.error)}
                    </span>
                  )}
                </button>
                <Money className="tabular shrink-0 font-bold">
                  {formatFloat(w.value, 'USD', lang, 2)}
                </Money>
                <button
                  type="button"
                  aria-label={t('ton.refresh')}
                  disabled={running[w.id]}
                  onClick={() => void refresh(w)}
                  className="grid size-10 shrink-0 place-items-center rounded-full bg-surface-2/70 ring-1 ring-line disabled:opacity-50"
                >
                  <RefreshCw size={16} className={running[w.id] ? 'animate-spin' : ''} />
                </button>
                <DisconnectButton wallet={w} />
              </GlassCard>
            ))}
          </section>
        )}

        <section className="flex flex-col gap-3">
          <SectionTitle>{t('ton.add')}</SectionTitle>
          <GlassCard className="flex flex-col gap-3">
            <ol className="flex list-decimal flex-col gap-1 pl-5 text-sm text-muted marker:text-lavender">
              <li>{t('wallets.step1')}</li>
              <li>{t('wallets.step2')}</li>
            </ol>
            <div className="flex items-end gap-2">
              <div className="min-w-0 flex-1">
                <TextField
                  label={t('ton.address')}
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  placeholder="0x… · T… · bc1… · …"
                  autoComplete="off"
                  spellCheck={false}
                />
              </div>
              <button
                type="button"
                onClick={() => void paste()}
                className="min-h-12 shrink-0 rounded-2xl bg-surface-2/70 px-3 text-sm font-medium text-lavender ring-1 ring-line"
              >
                {t('ton.paste')}
              </button>
            </div>
            {address.trim() &&
              (chain ? (
                <p className="flex items-start gap-2 px-1 text-sm text-income">
                  <CheckCircle2 size={16} className="mt-0.5 shrink-0" aria-hidden />
                  <span>
                    {t('wallets.detected', { name: CHAIN_META[chain].label })}
                    {chain === 'evm' && (
                      <span className="block text-xs text-muted">
                        {t('wallets.evmNets', { list: EVM_NETS.map((n) => n.name).join(', ') })}
                      </span>
                    )}
                  </span>
                </p>
              ) : ton ? (
                <p className="flex items-center gap-2 px-1 text-sm text-income">
                  <CheckCircle2 size={16} className="shrink-0" aria-hidden />
                  {t('wallets.detected', { name: 'Tonkeeper (TON)' })}
                </p>
              ) : (
                <p className="px-1 text-sm text-expense">{t('wallets.badAddress')}</p>
              ))}
            <TextField
              label={t('ton.name')}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={ton ? 'Tonkeeper' : chain ? CHAIN_META[chain].label : 'MetaMask'}
            />
            <PrimaryButton disabled={(!chain && !ton) || busy} onClick={() => void add()}>
              {busy ? <RefreshCw size={18} className="animate-spin" /> : <Plus size={18} />}
              {busy ? t('ton.reading') : t('ton.addButton')}
            </PrimaryButton>
            <p className="px-1 text-xs text-muted">{t('wallets.safe')}</p>
          </GlassCard>
        </section>

        {(wallets.some((w) => w.exchange === 'ton') || ton) && (
          <GlassCard padded={false} className="p-2">
            <ListRow
              icon={<IconBadge icon={KeyRound} color={TON_COLOR} size={40} />}
              title={t('hub.tonKey')}
              subtitle={t('hub.tonKeyHint')}
              onClick={() => navigate('/ton')}
            />
          </GlassCard>
        )}

        {(hasTronKey || wallets.some((w) => w.chain === 'tron') || chain === 'tron') && (
          <section className="flex flex-col gap-3">
            <SectionTitle>{t('wallets.tronKeyTitle')}</SectionTitle>
            <GlassCard className="flex flex-col gap-3">
              <p className="text-sm leading-relaxed text-muted">{t('wallets.tronKeyIntro')}</p>
              {hasTronKey ? (
                <div className="flex items-center justify-between gap-3">
                  <p className="flex items-center gap-2 font-medium">
                    <CheckCircle2 size={18} className="text-income" aria-hidden />
                    {t('ton.keySaved')}
                  </p>
                  <button
                    type="button"
                    onClick={() => void saveSecret('trongrid.key', null)}
                    className="flex min-h-11 items-center gap-2 text-sm font-medium text-expense"
                  >
                    <Trash2 size={16} aria-hidden />
                    {t('ton.keyRemove')}
                  </button>
                </div>
              ) : (
                <>
                  <TextField
                    label="TronGrid API key"
                    type="password"
                    autoComplete="off"
                    value={key}
                    onChange={(e) => setKey(e.target.value)}
                  />
                  <PrimaryButton
                    tone="ghost"
                    disabled={!key.trim()}
                    onClick={async () => {
                      await saveSecret('trongrid.key', key.trim())
                      setKey('')
                      toast(t('ton.keySaved'))
                    }}
                  >
                    <KeyRound size={18} />
                    {t('common.save')}
                  </PrimaryButton>
                </>
              )}
            </GlassCard>
          </section>
        )}
      </div>
    </Page>
  )
}
