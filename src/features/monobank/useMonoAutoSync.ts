import { useEffect } from 'react'
import { useSetting } from '../../shared/db/settings'
import { useLock } from '../security/LockGate'
import { useRates } from '../rates/useRates'
import { runSync, setSyncRates } from './sync'

/** When the app is opened (and unlocked), fetch new Monobank operations. */
export function useMonoAutoSync() {
  const auto = useSetting('mono.auto')
  const links = useSetting('mono.links')
  const locked = useLock((s) => s.locked)
  const { rates } = useRates()
  const linked = Object.keys(links).length > 0

  useEffect(() => setSyncRates(rates), [rates])

  useEffect(() => {
    if (!auto || !linked || locked) return
    const go = () => {
      if (document.visibilityState === 'visible' && navigator.onLine) void runSync()
    }
    go()
    document.addEventListener('visibilitychange', go)
    window.addEventListener('online', go)
    return () => {
      document.removeEventListener('visibilitychange', go)
      window.removeEventListener('online', go)
    }
  }, [auto, linked, locked])
}
