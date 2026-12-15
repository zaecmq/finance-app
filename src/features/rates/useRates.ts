import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect } from 'react'
import { create } from 'zustand'
import { db } from '../../shared/db/db'
import { useSetting } from '../../shared/db/settings'
import { fetchRates, type RateSource, type RatesSnapshot } from '../../shared/lib/rates'

const MAX_AGE = 60 * 60 * 1000 // refresh automatically once an hour
const RETRY_AFTER = 2 * 60 * 1000 // don't hammer the API after an error

interface RatesStatus {
  loading: boolean
  error: string | null
  lastAttempt: Record<string, number>
}

const useStatus = create<RatesStatus>(() => ({ loading: false, error: null, lastAttempt: {} }))

const cacheKey = (s: RateSource) => `snapshot:${s}`

export async function refreshRates(source: RateSource): Promise<void> {
  const st = useStatus.getState()
  if (st.loading) return
  useStatus.setState({
    loading: true,
    error: null,
    lastAttempt: { ...st.lastAttempt, [source]: Date.now() },
  })
  try {
    const snap = await fetchRates(source)
    await db.ratesCache.put({ key: cacheKey(source), data: snap, fetchedAt: snap.fetchedAt })
    useStatus.setState({ loading: false })
  } catch (e) {
    useStatus.setState({ loading: false, error: e instanceof Error ? e.message : String(e) })
  }
}

export interface UseRates {
  snapshot: RatesSnapshot | null
  rates: RatesSnapshot['rates'] | undefined
  source: RateSource
  /** the shown rates come from the other source because the chosen one isn't loaded yet */
  fallback: boolean
  loading: boolean
  error: string | null
  refresh: () => void
}

/** Current exchange rates (cached, refreshed hourly when online). */
export function useRates(): UseRates {
  const source = useSetting('rates.source')
  const rows = useLiveQuery(() => db.ratesCache.toArray())
  const { loading, error, lastAttempt } = useStatus()

  const own = rows?.find((r) => r.key === cacheKey(source))
  const other = rows?.find((r) => r.key.startsWith('snapshot:') && r !== own)
  const row = own ?? other
  const snapshot = (row?.data as RatesSnapshot | undefined) ?? null

  useEffect(() => {
    if (rows === undefined) return // still reading the cache
    const tryRefresh = () => {
      if (!navigator.onLine) return
      const stale = !own || Date.now() - own.fetchedAt > MAX_AGE
      const recentlyTried =
        Date.now() - (useStatus.getState().lastAttempt[source] ?? 0) < RETRY_AFTER
      if (stale && !recentlyTried) void refreshRates(source)
    }
    tryRefresh()
    window.addEventListener('online', tryRefresh)
    return () => window.removeEventListener('online', tryRefresh)
  }, [rows, own, source, lastAttempt])

  return {
    snapshot,
    // the other source fills currencies this one lacks (Monobank has only a few)
    rates:
      snapshot && other && other !== row
        ? { ...(other.data as RatesSnapshot).rates, ...snapshot.rates }
        : snapshot?.rates,
    source,
    fallback: !own && !!other,
    loading,
    error,
    refresh: () => void refreshRates(source),
  }
}
