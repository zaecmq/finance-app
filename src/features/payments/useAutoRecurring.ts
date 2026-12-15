import { useEffect, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { db } from '../../shared/db/db'
import { toast } from '../../shared/ui/Toast'
import { useRates } from '../rates/useRates'
import { runAutoRecurring } from './actions'

/**
 * Creates automatic regular payments when their day comes: on start, when the app
 * comes back to the screen, and every 15 minutes while it is open.
 */
export function useAutoRecurring(): void {
  const { t } = useTranslation()
  const { rates } = useRates()
  const ratesRef = useRef(rates)
  useEffect(() => {
    ratesRef.current = rates
  }, [rates])

  useEffect(() => {
    let busy = false
    const run = async () => {
      if (busy || document.visibilityState === 'hidden') return
      busy = true
      try {
        const n = await runAutoRecurring(db, Date.now(), ratesRef.current)
        if (n > 0) toast(t('recurring.autoCreated', { count: n }))
      } finally {
        busy = false
      }
    }
    const first = setTimeout(() => void run(), 1500)
    const timer = setInterval(() => void run(), 15 * 60 * 1000)
    const onVisible = () => void run()
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      clearTimeout(first)
      clearInterval(timer)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [t])
}
