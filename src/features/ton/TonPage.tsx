import { useLiveQuery } from 'dexie-react-hooks'
import { formatDistanceToNow } from 'date-fns'
import { CheckCircle2, KeyRound, Plus, RefreshCw, Trash2, Wallet } from 'lucide-react'
import { useState } from 'react'
import type { TFunction } from 'i18next'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router-dom'
import { useSetting } from '../../shared/db/settings'
import { dfLocale } from '../../shared/lib/dates'
import { IconBadge, PrimaryButton, TextField } from '../../shared/ui/Field'
import { GlassCard, SectionTitle } from '../../shared/ui/GlassCard'
import { Money } from '../../shared/ui/Money'
import { Page } from '../../shared/ui/Page'
import { formatFloat } from '../../shared/ui/Ticker'
import { toast } from '../../shared/ui/Toast'
import { saveSecret } from '../security/secrets'
import { isTonAddress, shortAddress, TON_COLOR, TonError } from './api'
import { addTonWallet, syncTon, tonHoldings, useTonSync } from './sync'
import { DisconnectButton } from '../wallets/DisconnectButton'

/** the message for a TON error */
export const tonErrorText = (t: TFunction, e: unknown) =>
  t(`ton.err_${e instanceof TonError ? e.kind : 'other'}` as 'ton.err_other')

/** Ще → Tonkeeper: TON wallets by their public address, and an optional TonAPI key. */
export function TonPage() {
  const { t, i18n } = useTranslation()
  const lang = i18n.language
  const navigate = useNavigate()
  const wallets = useLiveQuery(() => tonHoldings(), []) ?? []
  const running = useTonSync((s) => s.running)
  const hasKey = !!useSetting('secrets')['tonapi.key']
  const [address, setAddress] = useState('')
  const [name, setName] = useState('')
  const [key, setKey] = useState('')
  const [busy, setBusy] = useState(false)

  const valid = isTonAddress(address)
  const add = async () => {
    if (!valid) return
    if (wallets.some((w) => w.address === address.trim())) {
      toast(t('ton.already'), 'error')
      return
    }
    setBusy(true)
    try {
      await addTonWallet(address, name)
      setAddress('')
      setName('')
      toast(t('ton.added'))
    } catch (e) {
      toast(tonErrorText(t, e), 'error')
    } finally {
      setBusy(false)
    }
  }

  const paste = async () => {
    try {
      setAddress((await navigator.clipboard.readText()).trim())
    } catch {
      /* no clipboard access — typing works too */
    }
  }

  return (
    <Page title={t('ton.title')} back="/exchanges">
      <div className="mx-auto flex w-full max-w-2xl flex-col gap-6">
        <GlassCard className="flex items-center gap-3">
          <IconBadge icon={Wallet} color={TON_COLOR} size={48} />
          <p className="text-sm leading-relaxed text-muted">{t('ton.intro')}</p>
        </GlassCard>

        {wallets.length > 0 && (
          <section className="flex flex-col gap-2">
            <SectionTitle>{t('ton.wallets')}</SectionTitle>
            {wallets.map((w) => (
              <GlassCard key={w.id} className="flex items-center gap-3">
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
                  {w.error && <span className="block text-xs text-expense">{w.error}</span>}
                </button>
                <Money className="tabular shrink-0 font-bold">
                  {formatFloat(w.value, 'USD', lang, 2)}
                </Money>
                <button
                  type="button"
                  aria-label={t('ton.refresh')}
                  disabled={running[w.id]}
                  onClick={() =>
                    void syncTon(w)
                      .then(() => toast(t('ton.synced')))
                      .catch((e) => toast(tonErrorText(t, e), 'error'))
                  }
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
              <li>{t('ton.step1')}</li>
              <li>{t('ton.step2')}</li>
            </ol>
            <div className="flex items-end gap-2">
              <div className="min-w-0 flex-1">
                <TextField
                  label={t('ton.address')}
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  placeholder="UQ…"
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
            {address.trim() && !valid && (
              <p className="px-1 text-sm text-expense">{t('ton.badAddress')}</p>
            )}
            <TextField
              label={t('ton.name')}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Tonkeeper"
            />
            <PrimaryButton disabled={!valid || busy} onClick={() => void add()}>
              {busy ? <RefreshCw size={18} className="animate-spin" /> : <Plus size={18} />}
              {busy ? t('ton.reading') : t('ton.addButton')}
            </PrimaryButton>
            <p className="px-1 text-xs text-muted">{t('ton.safe')}</p>
          </GlassCard>
        </section>

        <section className="flex flex-col gap-3">
          <SectionTitle>{t('ton.keyTitle')}</SectionTitle>
          <GlassCard className="flex flex-col gap-3">
            <p className="text-sm leading-relaxed text-muted">{t('ton.keyIntro')}</p>
            {hasKey ? (
              <div className="flex items-center justify-between gap-3">
                <p className="flex items-center gap-2 font-medium">
                  <CheckCircle2 size={18} className="text-income" aria-hidden />
                  {t('ton.keySaved')}
                </p>
                <button
                  type="button"
                  onClick={() => void saveSecret('tonapi.key', null)}
                  className="flex min-h-11 items-center gap-2 text-sm font-medium text-expense"
                >
                  <Trash2 size={16} aria-hidden />
                  {t('ton.keyRemove')}
                </button>
              </div>
            ) : (
              <>
                <TextField
                  label={t('ton.key')}
                  type="password"
                  autoComplete="off"
                  value={key}
                  onChange={(e) => setKey(e.target.value)}
                />
                <PrimaryButton
                  tone="ghost"
                  disabled={!key.trim()}
                  onClick={async () => {
                    await saveSecret('tonapi.key', key.trim())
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
      </div>
    </Page>
  )
}
