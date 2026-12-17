import { CheckCircle2, KeyRound, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useSetting } from '../../shared/db/settings'
import { PrimaryButton, TextField } from '../../shared/ui/Field'
import { GlassCard, SectionTitle } from '../../shared/ui/GlassCard'
import { toast } from '../../shared/ui/Toast'
import { saveSecret } from '../security/secrets'
import { finnhubQuote } from '../savings/stockPrices'
import { OutLink, Steps } from './BingxPage'

/** Share prices: the user's free Finnhub key (without it shares take BingX or manual prices). */
export function FinnhubCard() {
  const { t } = useTranslation()
  const hasFinnhub = !!useSetting('secrets')['finnhub.key']
  const [finnhub, setFinnhub] = useState('')
  const [busy, setBusy] = useState<string | null>(null)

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

  return (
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
            <PrimaryButton disabled={!!busy || !finnhub.trim()} onClick={() => void saveFinnhub()}>
              <KeyRound size={18} />
              {busy === 'finnhub' ? t('ai.checking') : t('ai.connect')}
            </PrimaryButton>
          </>
        )}
      </GlassCard>
    </section>
  )
}
