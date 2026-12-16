import { format, startOfMonth } from 'date-fns'
import { CreditCard, ExternalLink, KeyRound, PiggyBank, RefreshCw, Unplug } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useAccounts } from '../../shared/data/hooks'
import { db } from '../../shared/db/db'
import {
  setSetting,
  useSetting,
  type MonoClientCache,
  type MonoLink,
} from '../../shared/db/settings'
import { formatMoney } from '../../shared/lib/money'
import { ConfirmSheet } from '../../shared/ui/Confirm'
import { IconBadge, PrimaryButton, TextField } from '../../shared/ui/Field'
import { GlassCard, SectionTitle } from '../../shared/ui/GlassCard'
import { Page } from '../../shared/ui/Page'
import { Switch } from '../../shared/ui/Switch'
import { toast } from '../../shared/ui/Toast'
import { readSecret, saveSecret } from '../security/secrets'
import { MonoError } from './api'
import { SyncLog } from './SyncLog'
import { Unlinked } from './Unlinked'
import { SyncStatus, useSecondsLeft } from './SyncStatus'
import { askNotifyPermission, loadClient, runSync, saveLinks, useMonoSync } from './sync'

const CARD_NAMES: Record<string, string> = {
  black: 'Чорна',
  white: 'Біла',
  platinum: 'Platinum',
  iron: 'Залізна',
  fop: 'ФОП',
  yellow: 'Жовта',
  eAid: 'єПідтримка',
  madeInUkraine: 'Made in Ukraine',
}

type Item = MonoClientCache['items'][number]
/** '' = do not import, 'new' = create an account, otherwise an app account id */
type Choice = string

function itemName(it: Item) {
  if (it.kind === 'jar') return it.title
  const name = CARD_NAMES[it.cardType ?? ''] ?? it.cardType ?? 'Mono'
  return `${name} · ${it.currency}`
}

/** Monobank: connect with a personal token, choose cards / jars, import, keep in sync. */
export function MonobankPage() {
  const { t } = useTranslation()
  const client = useSetting('mono.client')
  const secrets = useSetting('secrets')
  const hasToken = !!secrets['mono.token']

  return (
    <Page title="Monobank" back="/more">
      <div className="mx-auto flex w-full max-w-2xl flex-col gap-5">
        <SyncStatus />
        {!hasToken || !client ? <Connect /> : <Connected client={client} />}
        {hasToken && <SyncLog />}
        <p className="px-1 text-xs text-muted">{t('mono.privacy')}</p>
      </div>
    </Page>
  )
}

function Connect() {
  const { t } = useTranslation()
  const [token, setToken] = useState('')
  const [busy, setBusy] = useState(false)
  const left = useSecondsLeft(useMonoSync((s) => s.nextAt))

  const connect = async () => {
    const value = token.trim()
    if (!value) return
    setBusy(true)
    try {
      await loadClient(value)
      await saveSecret('mono.token', value)
      toast(t('mono.connected'))
    } catch (e) {
      const kind = e instanceof MonoError ? e.kind : 'other'
      toast(
        kind === 'token'
          ? t('mono.errToken')
          : kind === 'network'
            ? t('mono.errNetwork')
            : t('mono.errLimit'),
        'error',
      )
    } finally {
      setBusy(false)
    }
  }

  return (
    <section>
      <SectionTitle>{t('mono.connectTitle')}</SectionTitle>
      <GlassCard className="flex flex-col gap-4">
        <ol className="flex list-decimal flex-col gap-1.5 pl-5 text-sm text-muted marker:text-lavender">
          <li>{t('mono.step1')}</li>
          <li>{t('mono.step2')}</li>
          <li>{t('mono.step3')}</li>
        </ol>
        <a
          href="https://api.monobank.ua/"
          target="_blank"
          rel="noreferrer"
          className="flex min-h-12 items-center justify-center gap-2 rounded-2xl bg-surface-2/70 text-sm font-medium text-lavender ring-1 ring-line"
        >
          <ExternalLink size={16} aria-hidden />
          api.monobank.ua
        </a>
        <TextField
          label={t('mono.token')}
          type="password"
          autoComplete="off"
          value={token}
          onChange={(e) => setToken(e.target.value)}
          placeholder={t('mono.tokenPlaceholder')}
        />
        <PrimaryButton disabled={busy || !token.trim()} onClick={() => void connect()}>
          <KeyRound size={18} />
          {busy
            ? left > 0
              ? t('mono.nextIn', { seconds: left })
              : t('mono.checking')
            : t('mono.connect')}
        </PrimaryButton>
      </GlassCard>
    </section>
  )
}

function Connected({ client }: { client: MonoClientCache }) {
  const { t, i18n } = useTranslation()
  const lang = i18n.language
  const accounts = useAccounts()
  const links = useSetting('mono.links')
  const auto = useSetting('mono.auto')
  const running = useMonoSync((s) => s.running)
  const [refreshing, setRefreshing] = useState(false)
  const [confirmOff, setConfirmOff] = useState(false)
  const [today] = useState(() => format(new Date(), 'yyyy-MM-dd'))
  const [from, setFrom] = useState(() => format(startOfMonth(new Date()), 'yyyy-MM-dd'))

  const [touched, setTouched] = useState<Record<string, Choice>>({})

  // what is linked now, else a guess: same currency + kind, and the name says which card / jar
  const suggested = useMemo(() => {
    const next: Record<string, Choice> = {}
    const free = accounts.filter((a) => !a.deletedAt && !a.archived)
    const used = new Set<string>()
    const candidates = (it: Item) =>
      free.filter(
        (a) =>
          !used.has(a.id) &&
          a.currency === it.currency &&
          a.type === (it.kind === 'jar' ? 'bank_jar' : 'bank_card'),
      )
    // 1) already linked, 2) the name says which card / jar, 3) the only "mono" account left
    for (const it of client.items) {
      const linked = links[it.id]?.accountId
      if (linked && free.some((a) => a.id === linked)) {
        next[it.id] = linked
        used.add(linked)
      }
    }
    for (const it of client.items) {
      if (next[it.id]) continue
      const words =
        it.kind === 'jar'
          ? [it.title.toLowerCase()]
          : [CARD_NAMES[it.cardType ?? '']?.toLowerCase().slice(0, 4), it.cardType].filter(
              (w): w is string => !!w,
            )
      const byName = candidates(it).filter((a) =>
        words.some((w) => a.name.toLowerCase().includes(w)),
      )
      if (byName.length === 1) {
        next[it.id] = byName[0].id
        used.add(byName[0].id)
      }
    }
    for (const it of client.items) {
      if (next[it.id]) continue
      const mono = candidates(it).filter((a) => a.bank === 'monobank' || /mono|моно/i.test(a.name))
      if (it.kind === 'card' && mono.length === 1) {
        next[it.id] = mono[0].id
        used.add(mono[0].id)
      } else next[it.id] = it.balance !== 0 ? 'new' : ''
    }
    return next
  }, [client, links, accounts])
  const choice = { ...suggested, ...touched }
  const setChoice = (id: string, v: Choice) => setTouched((c) => ({ ...c, [id]: v }))

  const anyLinked = Object.keys(links).length > 0

  const refreshList = async () => {
    const token = await readSecret('mono.token')
    if (!token) return
    setRefreshing(true)
    try {
      await loadClient(token)
    } catch {
      toast(t('mono.errNetwork'), 'error')
    } finally {
      setRefreshing(false)
    }
  }

  const save = async () => {
    const start = new Date(`${from}T00:00:00`).getTime()
    const maxOrder = accounts.reduce((m, a) => Math.max(m, a.order), 0)
    const next: Record<string, MonoLink> = {}
    let order = maxOrder
    for (const it of client.items) {
      const c = choice[it.id] ?? ''
      if (!c) continue
      let accountId = c
      if (c === 'new') {
        accountId = await db.accounts.add({
          name:
            it.kind === 'jar'
              ? it.title
              : `Mono ${itemName(it).split(' · ')[0].toLowerCase()}${it.currency !== 'UAH' ? ` ${it.currency}` : ''}`,
          type: it.kind === 'jar' ? 'bank_jar' : 'bank_card',
          currency: it.currency,
          bank: 'monobank',
          icon: it.kind === 'jar' ? 'piggy-bank' : 'credit-card',
          color: it.kind === 'jar' ? '#F59E0B' : '#8B5CF6',
          initialBalance: 0,
          includeInTotal: true,
          archived: false,
          order: ++order,
        } as never)
      } else {
        await db.accounts.update(accountId, { bank: 'monobank' })
      }
      const old = links[it.id]
      next[it.id] = {
        accountId,
        kind: it.kind,
        creditLimit: it.creditLimit,
        // an earlier start date than before → fetch the missing history (duplicates are skipped)
        syncedTo: old && old.accountId === accountId ? Math.min(old.syncedTo, start) : start,
        bankBalance: it.balance,
        bankBalanceAt: client.fetchedAt,
      }
    }
    void askNotifyPermission()
    await saveLinks(next)
    toast(t('mono.saved'))
    void runSync({ force: true, full: true })
  }

  const disconnect = async () => {
    await saveSecret('mono.token', null)
    await setSetting('mono.links', {})
    await setSetting('mono.client', null)
    setConfirmOff(false)
    toast(t('mono.disconnected'))
  }

  return (
    <>
      <section>
        <SectionTitle>{client.name}</SectionTitle>
        <GlassCard className="flex flex-col gap-3">
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="font-medium">{t('mono.auto')}</p>
              <p className="text-sm text-muted">{t('mono.autoHint')}</p>
            </div>
            <Switch
              checked={auto}
              onChange={(v) => void setSetting('mono.auto', v)}
              label={t('mono.auto')}
            />
          </div>
          {anyLinked && (
            <PrimaryButton
              tone="ghost"
              disabled={running}
              onClick={() => {
                void askNotifyPermission()
                void runSync({ force: true, deep: true })
              }}
            >
              <RefreshCw size={18} />
              {t('mono.syncNow')}
            </PrimaryButton>
          )}
        </GlassCard>
      </section>

      <section>
        <SectionTitle
          action={
            <button
              type="button"
              onClick={() => void refreshList()}
              disabled={refreshing}
              className="min-h-11 px-2 text-sm font-medium text-lavender disabled:opacity-50"
            >
              {refreshing ? t('mono.checking') : t('mono.refreshList')}
            </button>
          }
        >
          {t('mono.whatToImport')}
        </SectionTitle>
        <GlassCard className="flex flex-col gap-1 p-2" padded={false}>
          {client.items.map((it) => (
            <div key={it.id} className="flex flex-col gap-2 rounded-2xl px-2 py-2.5">
              <div className="flex items-center gap-3">
                <IconBadge
                  icon={it.kind === 'jar' ? PiggyBank : CreditCard}
                  color={it.kind === 'jar' ? '#F59E0B' : '#8B5CF6'}
                  size={40}
                />
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium">{itemName(it)}</p>
                  <p className="truncate text-xs text-muted">
                    {it.pan ? `${it.pan} · ` : ''}
                    {formatMoney(it.balance, it.currency, { lang, compactZeroFraction: true })}
                  </p>
                </div>
              </div>
              <select
                aria-label={t('mono.linkTo', { name: itemName(it) })}
                value={choice[it.id] ?? ''}
                onChange={(e) => setChoice(it.id, e.target.value)}
                className="min-h-11 w-full rounded-xl bg-surface-2/80 px-3 text-sm ring-1 ring-line outline-none focus:ring-2 focus:ring-accent-soft"
              >
                <option value="">{t('mono.skip')}</option>
                <option value="new">{t('mono.newAccount')}</option>
                {accounts
                  .filter((a) => !a.deletedAt && !a.archived && a.currency === it.currency)
                  .map((a) => (
                    <option key={a.id} value={a.id}>
                      → {a.name}
                    </option>
                  ))}
              </select>
            </div>
          ))}
        </GlassCard>
      </section>

      <section>
        <SectionTitle>{t('mono.fromTitle')}</SectionTitle>
        <GlassCard className="flex flex-col gap-3">
          <TextField
            type="date"
            value={from}
            max={today}
            onChange={(e) => e.target.value && setFrom(e.target.value)}
          />
          <p className="text-sm text-muted">{t('mono.fromHint')}</p>
          <PrimaryButton
            disabled={running || !Object.values(choice).some(Boolean)}
            onClick={() => void save()}
          >
            {anyLinked ? t('mono.saveAndSync') : t('mono.startImport')}
          </PrimaryButton>
        </GlassCard>
      </section>

      <Unlinked />

      <button
        type="button"
        onClick={() => setConfirmOff(true)}
        className="flex min-h-12 items-center justify-center gap-2 rounded-2xl text-sm font-medium text-expense"
      >
        <Unplug size={18} aria-hidden />
        {t('mono.disconnect')}
      </button>
      <ConfirmSheet
        open={confirmOff}
        onClose={() => setConfirmOff(false)}
        title={t('mono.disconnect')}
        confirmLabel={t('mono.disconnect')}
        danger
        onConfirm={() => void disconnect()}
      >
        {t('mono.disconnectHint')}
      </ConfirmSheet>
    </>
  )
}
