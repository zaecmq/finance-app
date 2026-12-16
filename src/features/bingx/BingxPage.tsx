import type { TFunction } from 'i18next'
import {
  CheckCircle2,
  ChevronDown,
  Copy,
  ExternalLink,
  KeyRound,
  Link2,
  RefreshCw,
  Trash2,
} from 'lucide-react'
import { formatDistanceToNow } from 'date-fns'
import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router-dom'
import { setSetting, useSetting } from '../../shared/db/settings'
import { dfLocale } from '../../shared/lib/dates'
import { GlassCard, SectionTitle } from '../../shared/ui/GlassCard'
import { PrimaryButton, TextField } from '../../shared/ui/Field'
import { Money } from '../../shared/ui/Money'
import { Page } from '../../shared/ui/Page'
import { formatFloat } from '../../shared/ui/Ticker'
import { toast } from '../../shared/ui/Toast'
import { readSecret, saveSecret } from '../security/secrets'
import { finnhubQuote } from '../savings/stockPrices'
import { BingxError, normalizeProxy } from './api'
import { bingxHolding, syncBingx, useBingxSync } from './sync'
import { WORKER_CODE } from './worker'

/** a readable reason for a BingX failure */
export function bingxErrorText(t: TFunction, e: unknown): string {
  if (e instanceof BingxError) {
    if (e.kind === 'api') return `${t('bingx.err_api')}: ${e.message}`
    return t(`bingx.err_${e.kind}` as 'bingx.err_key')
  }
  return `${t('bingx.err_api')}: ${e instanceof Error ? e.message : String(e)}`
}

function Steps({ items }: { items: ReactNode[] }) {
  return (
    <ol className="flex list-decimal flex-col gap-1.5 pl-5 text-sm leading-relaxed text-muted marker:text-lavender">
      {items.map((x, i) => (
        <li key={i}>{x}</li>
      ))}
    </ol>
  )
}

function OutLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noreferrer"
      className="flex min-h-12 items-center justify-center gap-2 rounded-2xl bg-surface-2/70 text-sm font-medium text-lavender ring-1 ring-line"
    >
      <ExternalLink size={16} aria-hidden />
      {children}
    </a>
  )
}

/** Ще → BingX і акції: connect the exchange (through the user's Cloudflare Worker) and Finnhub. */
export function BingxPage() {
  const { t, i18n } = useTranslation()
  const lang = i18n.language
  const navigate = useNavigate()
  const savedProxy = useSetting('bingx.proxy')
  const secrets = useSetting('secrets')
  const running = useBingxSync((s) => s.running)
  const holding = useLiveQuery(() => bingxHolding(), [])
  const connected = !!savedProxy && !!secrets['bingx.key'] && !!secrets['bingx.secret']
  const hasFinnhub = !!secrets['finnhub.key']

  const [proxy, setProxy] = useState('')
  const [apiKey, setApiKey] = useState('')
  const [secret, setSecret] = useState('')
  const [finnhub, setFinnhub] = useState('')
  const [busy, setBusy] = useState<string | null>(null)
  const [showCode, setShowCode] = useState(false)
  const [proxyOk, setProxyOk] = useState<boolean | null>(null)

  useEffect(() => {
    if (savedProxy) setProxy(savedProxy)
  }, [savedProxy])

  const copyCode = async () => {
    try {
      await navigator.clipboard.writeText(WORKER_CODE)
      toast(t('bingx.copied'))
    } catch {
      setShowCode(true)
    }
  }

  const checkProxy = async (): Promise<boolean> => {
    const url = normalizeProxy(proxy)
    if (!url) return false
    try {
      const r = await fetch(`${url}/`, { cache: 'no-store' })
      const ok = r.ok && (await r.text()).trim() === 'ok'
      setProxyOk(ok)
      return ok
    } catch {
      setProxyOk(false)
      return false
    }
  }

  const connect = async () => {
    setBusy('connect')
    try {
      if (!(await checkProxy())) {
        toast(t('bingx.err_proxy'), 'error')
        return
      }
      await setSetting('bingx.proxy', normalizeProxy(proxy))
      await saveSecret('bingx.key', apiKey.trim())
      await saveSecret('bingx.secret', secret.trim())
      await syncBingx()
      setApiKey('')
      setSecret('')
      toast(t('bingx.connected'))
    } catch (e) {
      toast(bingxErrorText(t, e), 'error')
    } finally {
      setBusy(null)
    }
  }

  const disconnect = async () => {
    await saveSecret('bingx.key', null)
    await saveSecret('bingx.secret', null)
    toast(t('bingx.disconnected'))
  }

  const saveFinnhub = async () => {
    setBusy('finnhub')
    try {
      const q = await finnhubQuote('AAPL', finnhub.trim())
      if (!q) throw new Error('no data')
      await saveSecret('finnhub.key', finnhub.trim())
      setFinnhub('')
      toast(t('bingx.finnhubOk', { price: q.price.toFixed(2) }))
    } catch {
      toast(t('bingx.finnhubBad'), 'error')
    } finally {
      setBusy(null)
    }
  }

  const refresh = async () => {
    try {
      await syncBingx()
      toast(t('bingx.synced'))
    } catch (e) {
      toast(bingxErrorText(t, e), 'error')
    }
  }

  return (
    <Page title={t('bingx.title')} back="/more">
      <div className="mx-auto flex w-full max-w-2xl flex-col gap-6">
        <section className="flex flex-col gap-3">
          <SectionTitle>BingX</SectionTitle>
          <GlassCard className="flex flex-col gap-3">
            <p className="text-sm leading-relaxed text-muted">{t('bingx.intro')}</p>

            {connected ? (
              <>
                <p className="flex items-center gap-2 font-medium">
                  <CheckCircle2 size={18} className="text-income" aria-hidden />
                  {t('bingx.ready')}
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
                <p className="font-semibold">{t('bingx.step1Title')}</p>
                <Steps items={[t('bingx.w1'), t('bingx.w2'), t('bingx.w3'), t('bingx.w4')]} />
                <OutLink href="https://dash.cloudflare.com/sign-up/workers-and-pages">
                  dash.cloudflare.com
                </OutLink>
                <div className="grid grid-cols-2 gap-2">
                  <PrimaryButton tone="ghost" onClick={() => void copyCode()}>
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
                  onChange={(e) => {
                    setProxy(e.target.value)
                    setProxyOk(null)
                  }}
                  onBlur={() => proxy.trim() && void checkProxy()}
                  placeholder="https://finance-bingx.….workers.dev"
                  autoComplete="off"
                  inputMode="url"
                />
                {proxyOk !== null && (
                  <p className={`-mt-2 px-1 text-xs ${proxyOk ? 'text-income' : 'text-expense'}`}>
                    {proxyOk ? t('bingx.proxyOk') : t('bingx.err_proxy')}
                  </p>
                )}

                <p className="pt-2 font-semibold">{t('bingx.step2Title')}</p>
                <Steps items={[t('bingx.k1'), t('bingx.k2'), t('bingx.k3'), t('bingx.k4')]} />
                <OutLink href="https://bingx.com/en/accounts/api">bingx.com → API</OutLink>
                <TextField
                  label="API Key"
                  value={apiKey}
                  onChange={(e) => setApiKey(e.target.value)}
                  autoComplete="off"
                />
                <TextField
                  label="Secret Key"
                  type="password"
                  value={secret}
                  onChange={(e) => setSecret(e.target.value)}
                  autoComplete="off"
                />
                <PrimaryButton
                  disabled={!!busy || !proxy.trim() || !apiKey.trim() || !secret.trim()}
                  onClick={() => void connect()}
                >
                  <Link2 size={18} />
                  {busy === 'connect' ? t('bingx.connecting') : t('bingx.connect')}
                </PrimaryButton>
                <p className="px-1 text-xs leading-relaxed text-muted">{t('bingx.safety')}</p>
              </>
            )}
          </GlassCard>
        </section>

        <section className="flex flex-col gap-3">
          <SectionTitle>{t('bingx.stocksTitle')}</SectionTitle>
          <GlassCard className="flex flex-col gap-3">
            <p className="text-sm leading-relaxed text-muted">{t('bingx.stocksIntro')}</p>
            {hasFinnhub ? (
              <div className="flex items-center justify-between gap-3">
                <p className="flex items-center gap-2 font-medium">
                  <CheckCircle2 size={18} className="text-income" aria-hidden />
                  {t('bingx.finnhubReady')}
                </p>
                <button
                  type="button"
                  onClick={() => void saveSecret('finnhub.key', null)}
                  className="flex min-h-11 items-center gap-2 text-sm font-medium text-expense"
                >
                  <Trash2 size={16} aria-hidden />
                  {t('ai.disconnect')}
                </button>
              </div>
            ) : (
              <>
                <Steps items={[t('bingx.f1'), t('bingx.f2')]} />
                <OutLink href="https://finnhub.io/register">finnhub.io</OutLink>
                <TextField
                  label={t('bingx.finnhubKey')}
                  type="password"
                  value={finnhub}
                  onChange={(e) => setFinnhub(e.target.value)}
                  autoComplete="off"
                />
                <PrimaryButton
                  disabled={!!busy || !finnhub.trim()}
                  onClick={() => void saveFinnhub()}
                >
                  <KeyRound size={18} />
                  {busy === 'finnhub' ? t('ai.checking') : t('ai.connect')}
                </PrimaryButton>
              </>
            )}
          </GlassCard>
        </section>
      </div>
    </Page>
  )
}

/** used by the stock form: is a Finnhub key saved? */
export async function finnhubReady(): Promise<boolean> {
  return !!(await readSecret('finnhub.key'))
}
