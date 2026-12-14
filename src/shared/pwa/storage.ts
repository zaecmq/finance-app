import { useCallback, useEffect, useState } from 'react'

/**
 * Asks the browser to keep our data even when the device runs low on space
 * ("persistent storage"). Chrome on Android usually grants it once the app is installed.
 */
export async function requestPersistentStorage(): Promise<boolean> {
  if (!navigator.storage?.persist) return false
  if (await navigator.storage.persisted()) return true
  return navigator.storage.persist()
}

export type PersistState = 'unknown' | 'persisted' | 'not-persisted' | 'unsupported'

const supported = () => typeof navigator !== 'undefined' && !!navigator.storage?.persisted

async function readState(): Promise<PersistState> {
  return (await navigator.storage.persisted()) ? 'persisted' : 'not-persisted'
}

export function usePersistState(): [PersistState, () => Promise<void>] {
  const [state, setState] = useState<PersistState>(() => (supported() ? 'unknown' : 'unsupported'))

  useEffect(() => {
    if (!supported()) return
    let alive = true
    void readState().then((s) => alive && setState(s))
    return () => {
      alive = false
    }
  }, [])

  const request = useCallback(async () => {
    await requestPersistentStorage()
    setState(await readState())
  }, [])

  return [state, request]
}
