import { format } from 'date-fns'
import { ChevronDown } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useSetting } from '../../shared/db/settings'
import { formatMoney } from '../../shared/lib/money'
import { GlassCard } from '../../shared/ui/GlassCard'

/** What the app asked the bank and what came back — to find out why something is missing. */
export function SyncLog() {
  const { t, i18n } = useTranslation()
  const list = useSetting('mono.log')
  const time = (ms: number) => format(ms, 'dd.MM HH:mm:ss')

  return (
    <GlassCard padded={false}>
      <details className="group">
        <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between px-4 font-medium">
          {t('mono.logTitle')}
          <ChevronDown
            size={18}
            className="text-muted transition-transform group-open:rotate-180"
          />
        </summary>
        <div className="flex flex-col gap-2 px-4 pb-4 text-sm">
          {list.length === 0 && <p className="text-muted">{t('mono.logEmpty')}</p>}
          {list.map((e, i) => (
            <div key={i} className="border-t border-line/50 pt-2">
              <p className="tabular text-xs text-muted">{time(e.at)}</p>
              {e.kind === 'check' && (
                <p>
                  {e.changed.length
                    ? t('mono.logChanged', { list: e.changed.join(', ') })
                    : t('mono.logNoChange')}
                </p>
              )}
              {e.kind === 'statement' && (
                <>
                  <p>
                    {t('mono.logStatement', {
                      account: e.account,
                      items: e.items,
                      added: e.added,
                      matched: e.matched,
                    })}
                  </p>
                  {e.newest && (
                    <p className="text-muted">
                      {t('mono.logNewest', {
                        text: e.newest.text,
                        amount: formatMoney(e.newest.amount, e.newest.currency, {
                          lang: i18n.language,
                          signed: true,
                        }),
                        time: time(e.newest.at),
                      })}
                    </p>
                  )}
                </>
              )}
              {e.kind === 'lag' && (
                <p className="text-amber-400">{t('mono.logLag', { account: e.account })}</p>
              )}
              {e.kind === 'error' && (
                <p className="text-expense">{t('mono.errOther', { message: e.message })}</p>
              )}
            </div>
          ))}
        </div>
      </details>
    </GlassCard>
  )
}
