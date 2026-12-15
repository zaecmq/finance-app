import { format } from 'date-fns'
import { AlertTriangle, CheckCircle2, Loader2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { useAccounts } from '../../shared/data/hooks'
import { dfLocale } from '../../shared/lib/dates'
import { GlassCard } from '../../shared/ui/GlassCard'
import { useMonoSync } from './sync'

export function useSecondsLeft(at: number) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (!at) return
    const id = setInterval(() => setNow(Date.now()), 500)
    return () => clearInterval(id)
  }, [at])
  return at ? Math.max(0, Math.ceil((at - now) / 1000)) : 0
}

/** Progress of a Monobank import: what is being fetched, how long to wait, what was added. */
export function SyncStatus({ compact }: { compact?: boolean }) {
  const { t, i18n } = useTranslation()
  const s = useMonoSync()
  const accounts = useAccounts()
  const left = useSecondsLeft(s.nextAt)
  if (!s.running && !s.error && !(s.finishedAt && !compact)) return null

  const accName = accounts.find((a) => a.id === s.current?.accountId)?.name ?? ''
  const month = s.current
    ? format(s.current.from, 'LLLL yyyy', { locale: dfLocale(i18n.language) })
    : ''
  const pct = s.total ? Math.round((s.done / s.total) * 100) : 0
  const summary = t('mono.summary', { added: s.added, matched: s.matched, transfers: s.transfers })

  if (s.error) {
    const msg =
      s.error.kind === 'token'
        ? t('mono.errToken')
        : s.error.kind === 'network'
          ? t('mono.errNetwork')
          : s.error.kind === 'limit'
            ? t('mono.errLimit')
            : t('mono.errOther', { message: s.error.message })
    return (
      <GlassCard className="flex items-start gap-3">
        <AlertTriangle size={20} className="mt-0.5 shrink-0 text-expense" aria-hidden />
        <div className="min-w-0 flex-1 text-sm">
          <p className="font-medium">{t('mono.errTitle')}</p>
          <p className="text-muted">{msg}</p>
          {compact && (
            <Link to="/monobank" className="mt-1 inline-block font-medium text-lavender">
              {t('mono.open')}
            </Link>
          )}
        </div>
      </GlassCard>
    )
  }

  if (!s.running)
    return (
      <GlassCard className="flex items-center gap-3 text-sm">
        <CheckCircle2 size={20} className="shrink-0 text-income" aria-hidden />
        <div className="min-w-0">
          <p className="font-medium">{t('mono.finished')}</p>
          <p className="text-muted">{summary}</p>
        </div>
      </GlassCard>
    )

  // Home: one slim line, so it does not push the balance down
  if (compact)
    return (
      <div className="glass relative flex min-h-9 items-center gap-2 overflow-hidden rounded-full px-3 text-xs text-muted">
        <Loader2 size={14} className="shrink-0 animate-spin text-lavender" aria-hidden />
        <span className="min-w-0 flex-1 truncate">
          Monobank · {accName ? `${accName}, ${month}` : t('mono.connecting')}
        </span>
        <span className="tabular shrink-0">
          {left > 0 ? t('mono.secShort', { seconds: left }) : `${pct}%`}
        </span>
        <span
          className="absolute bottom-0 left-0 h-0.5 bg-accent transition-all"
          style={{ width: `${pct}%` }}
          aria-hidden
        />
      </div>
    )

  return (
    <GlassCard className="flex flex-col gap-2 text-sm">
      <div className="flex items-center gap-2">
        <Loader2 size={18} className="shrink-0 animate-spin text-lavender" aria-hidden />
        <p className="min-w-0 flex-1 truncate font-medium">
          {accName ? t('mono.importing', { account: accName, month }) : t('mono.connecting')}
        </p>
        <span className="tabular text-muted">{pct}%</span>
      </div>
      <div className="h-1.5 overflow-hidden rounded-full bg-surface-2">
        <div
          className="h-full rounded-full bg-accent transition-all"
          style={{ width: `${pct}%` }}
        />
      </div>
      <p className="text-muted">
        {left > 0 ? t('mono.nextIn', { seconds: left }) : t('mono.loading')}
        {!compact && s.added + s.matched > 0 ? ` · ${summary}` : ''}
      </p>
    </GlassCard>
  )
}
