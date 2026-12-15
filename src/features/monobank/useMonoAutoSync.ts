import { useEffect } from 'react'
import { useSetting } from '../../shared/db/settings'
import { useLock } from '../security/LockGate'
import { useRates } from '../rates/useRates'
import { runSync, setSyncRates, useMonoSync } from './sync'

/** When the app is opened (and unlocked), fetch new Monobank operations. */
export function useMonoAutoSync() {
  const auto = useSetting('mono.auto')
  const links = useSetting('mono.links')
  const locked = useLock((s) => s.locked)
  const { rates } = useRates()
  const linked = Object.keys(links).length > 0

  useEffect(() => setSyncRates(rates), [rates])

  // a long import: keep the screen on while the app is open (the bank allows 1 request a minute)
  const running = useMonoSync((s) => s.running)
  useEffect(() => {
    if (!running || !('wakeLock' in navigator)) return
    let lock: WakeLockSentinel | null = null
    let stop = false
    const take = async () => {
      if (stop || document.visibilityState !== 'visible') return
      try {
        lock = await navigator.wakeLock.request('screen')
      } catch {
        /* battery saver etc. — fine without it */
      }
    }
    void take()
    document.addEventListener('visibilitychange', take)
    return () => {
      stop = true
      document.removeEventListener('visibilitychange', take)
      void lock?.release().catch(() => {})
    }
  }, [running])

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
