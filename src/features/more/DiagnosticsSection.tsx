import { format } from 'date-fns'
import { Bug, Copy, RotateCw, Trash2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { APP_BUILD, APP_PHASE, APP_VERSION } from '../../shared/config'
import { db } from '../../shared/db/db'
import { clearErrors, hardReload, readErrors, type LoggedError } from '../../shared/diagnostics'
import { isStandalone } from '../../shared/pwa/install'
import { useDebug } from '../../shared/debug'
import { PrimaryButton } from '../../shared/ui/Field'
import { Switch } from '../../shared/ui/Switch'
import { GlassCard, SectionTitle } from '../../shared/ui/GlassCard'
import { toast } from '../../shared/ui/Toast'

async function environment(): Promise<string> {
  const counts = await Promise.all([
    db.accounts.count(),
    db.transactions.count(),
    db.categories.count(),
    db.settings.count(),
  ]).catch((e: unknown) => [String(e)])
  const persisted = await navigator.storage?.persisted?.().catch(() => null)
  return [
    `v${APP_VERSION} · build ${APP_BUILD}`,
    `standalone=${isStandalone()} persisted=${persisted} db.v=${db.verno} open=${db.isOpen()}`,
    `counts a/t/c/s = ${counts.join('/')}`,
    navigator.userAgent,
  ].join('\n')
}

export function DiagnosticsSection({ bare }: { bare?: boolean } = {}) {
  const { t } = useTranslation()
  const [errors, setErrors] = useState<LoggedError[]>(() => readErrors())
  const [env, setEnv] = useState('')
  const debugOn = useDebug((s) => s.enabled)
  const setDebug = useDebug((s) => s.setEnabled)

  useEffect(() => {
    void environment().then(setEnv)
    const id = setInterval(() => setErrors(readErrors()), 2000)
    return () => clearInterval(id)
  }, [])

  const text = [
    env,
    '',
    ...errors.map(
      (e) =>
        `${format(e.t, 'dd.MM HH:mm:ss')} [${e.where}] ${e.msg}${e.stack ? `\n${e.stack}` : ''}`,
    ),
  ].join('\n')

  return (
    <section className="lg:col-span-2">
      {!bare && <SectionTitle>{t('diag.title')}</SectionTitle>}
      <GlassCard className="flex flex-col gap-3">
        <div className="flex items-center gap-3">
          <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-accent/15 text-lavender">
            <Bug size={19} aria-hidden />
          </span>
          <div className="min-w-0 flex-1">
            <p className="font-medium">
              {t('more.version', { version: APP_VERSION, phase: APP_PHASE })}
            </p>
            <p className="text-sm text-muted">
              {t('diag.build')}: {APP_BUILD}
            </p>
          </div>
        </div>
        {errors.length === 0 ? (
          <p className="text-sm text-muted">{t('diag.none')}</p>
        ) : (
          <div className="max-h-64 overflow-auto rounded-2xl bg-surface-2/70 p-3 font-mono text-xs leading-relaxed ring-1 ring-line">
            {errors.map((e) => (
              <p key={e.t + e.msg} className="mb-2 break-words">
                <span className="text-muted">
                  {format(e.t, 'dd.MM HH:mm:ss')} [{e.where}]
                </span>{' '}
                <span className="text-expense">{e.msg}</span>
              </p>
            ))}
          </div>
        )}
        <div className="grid grid-cols-3 gap-2">
          <PrimaryButton
            tone="ghost"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(text)
                toast(t('diag.copied'))
              } catch {
                toast(t('diag.copyFailed'), 'error')
              }
            }}
          >
            <Copy size={16} />
            <span className="text-sm">{t('diag.copy')}</span>
          </PrimaryButton>
          <PrimaryButton
            tone="ghost"
            onClick={() => {
              clearErrors()
              setErrors([])
            }}
          >
            <Trash2 size={16} />
            <span className="text-sm">{t('diag.clear')}</span>
          </PrimaryButton>
          <PrimaryButton tone="ghost" onClick={() => void hardReload()}>
            <RotateCw size={16} />
            <span className="text-sm">{t('diag.reload')}</span>
          </PrimaryButton>
        </div>
        <p className="text-xs text-muted">{t('diag.reloadHint')}</p>
        <div className="flex items-center gap-3 border-t border-line pt-3">
          <p className="min-w-0 flex-1 text-sm">{t('diag.debug')}</p>
          <Switch checked={debugOn} onChange={setDebug} label={t('diag.debug')} />
        </div>
      </GlassCard>
    </section>
  )
}
