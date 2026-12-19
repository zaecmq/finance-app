import type { TFunction } from 'i18next'
import { formatDistanceToNow } from 'date-fns'
import { useLiveQuery } from 'dexie-react-hooks'
import { CheckCircle2, ChevronDown, Copy, Link2, RefreshCw, Trash2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Navigate, useNavigate, useParams } from 'react-router-dom'
import { setSetting, useSetting } from '../../shared/db/settings'
import { dfLocale } from '../../shared/lib/dates'
import { PrimaryButton, TextField } from '../../shared/ui/Field'
import { GlassCard, SectionTitle } from '../../shared/ui/GlassCard'
import { Money } from '../../shared/ui/Money'
import { Page } from '../../shared/ui/Page'
import { formatFloat } from '../../shared/ui/Ticker'
import { toast } from '../../shared/ui/Toast'
import { normalizeProxy } from '../bingx/api'
import { OutLink, Steps } from '../bingx/BingxPage'
import { WORKER_CODE, WORKER_VERSION } from '../bingx/worker'
import { saveSecret, type SecretName } from '../security/secrets'
import { ExchangeError, workerVersion } from './api'
import { EXCHANGES, isExchangeId, type ExchangeId } from './meta'
import { exchangeHolding, syncExchange, useExchangeSync } from './sync'

/** a readable reason for an exchange failure */
export function exchangeErrorText(t: TFunction, e: unknown): string {
  if (e instanceof ExchangeError) {
    if (e.kind === 'api') return `${t('bingx.err_api')}: ${e.message}`
    return t(`exch.err_${e.kind}` as 'exch.err_key')
  }
  return `${t('bingx.err_api')}: ${e instanceof Error ? e.message : String(e)}`
}

/** step 1: the user's Cloudflare worker — set it up, or update it to the code for every exchange */
function WorkerStep({ version, onSaved }: { version: number | null; onSaved: () => void }) {
  const { t } = useTranslation()
  const saved = useSetting('bingx.proxy')
  const [proxy, setProxy] = useState(saved ?? '')
  const [showCode, setShowCode] = useState(false)
  const [busy, setBusy] = useState(false)
  const update = !!saved && version !== null && version > 0 && version < WORKER_VERSION

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(WORKER_CODE)
      toast(t('bingx.copied'))
    } catch {
      setShowCode(true)
    }
  }
  const check = async () => {
    setBusy(true)
    const v = await workerVersion(proxy)
    setBusy(false)
    if (v >= WORKER_VERSION) {
      await setSetting('bingx.proxy', normalizeProxy(proxy))
      toast(t('bingx.proxyOk'))
      onSaved()
    } else toast(t(v > 0 ? 'exch.err_old' : 'exch.err_proxy'), 'error')
  }

  return (
    <>
      <p className="font-semibold">{update ? t('exch.updateTitle') : t('bingx.step1Title')}</p>
      {update ? (
        <Steps items={[t('exch.u1'), t('exch.u2'), t('exch.u3')]} />
      ) : (
        <>
          <Steps items={[t('bingx.w1'), t('bingx.w2'), t('bingx.w3'), t('bingx.w4')]} />
          <OutLink href="https://dash.cloudflare.com/sign-up/workers-and-pages">
            dash.cloudflare.com
          </OutLink>
        </>
      )}
      <div className="grid grid-cols-2 gap-2">
        <PrimaryButton tone="ghost" onClick={() => void copy()}>
          <Copy size={16} />
          <span className="text-sm">{t('bingx.copyCode')}</span>
        </PrimaryButton>
        <PrimaryButton tone="ghost" onClick={() => setShowCode((v) => !v)}>
          <ChevronDown
            size={16}
            className={`transition-transform ${showCode ? 'rotate-180' : ''}`}
          />
          <span className="text-sm">{t('bingx.showCode')}</span>
        </PrimaryButton>
      </div>
      {showCode && (
        <pre className="max-h-64 overflow-auto rounded-2xl bg-surface-2/80 p-3 text-[11px] leading-snug ring-1 ring-line select-all">
          {WORKER_CODE}
        </pre>
      )}
      <TextField
        label={t('bingx.proxy')}
        value={proxy}
        onChange={(e) => setProxy(e.target.value)}
        placeholder="https://finance-bingx.….workers.dev"
        autoComplete="off"
        inputMode="url"
      />
      <PrimaryButton tone="ghost" disabled={busy || !proxy.trim()} onClick={() => void check()}>
        {busy ? <RefreshCw size={16} className="animate-spin" /> : <CheckCircle2 size={16} />}
        {t('exch.checkWorker')}
      </PrimaryButton>
    </>
  )
}

/** Ще → Біржі й ринки → OKX / Binance / WhiteBIT: connect with a read-only key. */
export function ExchangePage() {
  const { id } = useParams()
  if (!isExchangeId(id)) return <Navigate to="/exchanges" replace />
  return <ExchangeSetup id={id} />
}

function ExchangeSetup({ id }: { id: ExchangeId }) {
  const { t, i18n } = useTranslation()
  const lang = i18n.language
  const navigate = useNavigate()
  const meta = EXCHANGES[id]
  const proxy = useSetting('bingx.proxy')
  const secrets = useSetting('secrets')
  const running = !!useExchangeSync((s) => s.running[id])
  const holding = useLiveQuery(() => exchangeHolding(id), [id])
  const connected = meta.fields.every((f) => !!secrets[f.secret]) && !!proxy
  const [version, setVersion] = useState<number | null>(null)
  const [values, setValues] = useState<Partial<Record<SecretName, string>>>({})
  const [busy, setBusy] = useState(false)

  // is the saved worker new enough for this exchange?
  useEffect(() => {
    let alive = true
    if (proxy) void workerVersion(proxy).then((v) => alive && setVersion(v))
    else setVersion(0)
    return () => {
      alive = false
    }
  }, [proxy])
  const workerReady = !!proxy && (version ?? 0) >= WORKER_VERSION

  const connect = async () => {
    setBusy(true)
    try {
      for (const f of meta.fields) await saveSecret(f.secret, (values[f.secret] ?? '').trim())
      await syncExchange(id)
      setValues({})
      toast(t('exch.connected', { name: meta.name }))
    } catch (e) {
      // a wrong key: forget it, so the form stays open
      if (e instanceof ExchangeError && e.kind === 'key')
        for (const f of meta.fields) await saveSecret(f.secret, null)
      toast(exchangeErrorText(t, e), 'error')
    } finally {
      setBusy(false)
    }
  }
  const disconnect = async () => {
    for (const f of meta.fields) await saveSecret(f.secret, null)
    toast(t('exch.disconnected', { name: meta.name }))
  }
  const refresh = () =>
    syncExchange(id)
      .then(() => toast(t('bingx.synced')))
      .catch((e) => toast(exchangeErrorText(t, e), 'error'))

  const steps = [1, 2, 3, 4].map((n) => t(`exch.${id}.k${n}` as 'exch.okx.k1'))

  return (
    <Page title={meta.name} back="/exchanges">
      <div className="mx-auto flex w-full max-w-2xl flex-col gap-6">
        <section className="flex flex-col gap-3">
          <SectionTitle>{meta.name}</SectionTitle>
          <GlassCard className="flex flex-col gap-3">
            <p className="text-sm leading-relaxed text-muted">
              {t('exch.intro', { name: meta.name })}
            </p>
            {connected ? (
              <>
                <p className="flex items-center gap-2 font-medium">
                  <CheckCircle2 size={18} className="text-income" aria-hidden />
                  {t('exch.ready', { name: meta.name })}
                </p>
                {holding && (
                  <button
                    type="button"
                    onClick={() => navigate('/savings')}
                    className="flex items-center justify-between gap-3 rounded-2xl bg-surface-2/60 p-3 text-left ring-1 ring-line"
                  >
                    <span className="min-w-0">
                      <span className="block text-sm text-muted">
                        {t('bingx.updated', {
                          ago: formatDistanceToNow(holding.syncedAt, {
                            addSuffix: true,
                            locale: dfLocale(lang),
                          }),
                        })}
                      </span>
                      {holding.error && (
                        <span className="block text-xs text-expense">{holding.error}</span>
                      )}
                    </span>
                    <Money className="tabular text-lg font-bold">
                      {formatFloat(holding.value, 'USD', lang, 2)}
                    </Money>
                  </button>
                )}
                {!workerReady && version !== null && (
                  <p className="text-sm text-expense">{t('exch.err_old')}</p>
                )}
                <div className="flex flex-wrap gap-x-5">
                  <button
                    type="button"
                    disabled={running}
                    onClick={() => void refresh()}
                    className="flex min-h-11 items-center gap-2 text-sm font-medium text-lavender disabled:opacity-50"
                  >
                    <RefreshCw size={16} className={running ? 'animate-spin' : ''} />
                    {t('bingx.refresh')}
                  </button>
                  <button
                    type="button"
                    onClick={() => void disconnect()}
                    className="flex min-h-11 items-center gap-2 text-sm font-medium text-expense"
                  >
                    <Trash2 size={16} aria-hidden />
                    {t('bingx.disconnect')}
                  </button>
                </div>
              </>
            ) : (
              <>
                {workerReady ? (
                  <p className="flex items-center gap-2 text-sm font-medium text-income">
                    <CheckCircle2 size={16} aria-hidden />
                    {t('exch.workerReady')}
                  </p>
                ) : (
                  version !== null && <WorkerStep version={version} onSaved={() => setVersion(2)} />
                )}

                <p className="pt-2 font-semibold">{t('exch.step2Title', { name: meta.name })}</p>
                <Steps items={steps} />
                <OutLink href={meta.keyUrl}>{meta.keyUrlLabel}</OutLink>
                {meta.fields.map((f) => (
                  <TextField
                    key={f.secret}
                    label={f.label}
                    type={f.password ? 'password' : 'text'}
                    value={values[f.secret] ?? ''}
                    onChange={(e) => setValues((v) => ({ ...v, [f.secret]: e.target.value }))}
                    autoComplete="off"
                  />
                ))}
                <PrimaryButton
                  disabled={
                    busy ||
                    !workerReady ||
                    meta.fields.some((f) => !(values[f.secret] ?? '').trim())
                  }
                  onClick={() => void connect()}
                >
                  <Link2 size={18} />
                  {busy ? t('bingx.connecting') : t('exch.connect')}
                </PrimaryButton>
                <p className="px-1 text-xs leading-relaxed text-muted">{t('exch.safety')}</p>
              </>
            )}
          </GlassCard>
        </section>
      </div>
    </Page>
  )
}
