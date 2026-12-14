import { dlog } from './debug'
import { toast } from './ui/Toast'

/**
 * Error reporting without a server: every unexpected error is shown as a red toast
 * and kept in a small local log (More → About → Diagnostics) so the user can send a screenshot.
 */

export interface LoggedError {
  t: number
  msg: string
  where: string
  stack?: string
}

const KEY = 'error-log'
const MAX = 20

export function readErrors(): LoggedError[] {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? '[]') as LoggedError[]
  } catch {
    return []
  }
}

export function clearErrors(): void {
  try {
    localStorage.removeItem(KEY)
  } catch {
    /* ignore */
  }
}

export function describeError(e: unknown): string {
  if (e instanceof Error) {
    const inner = (e as Error & { inner?: unknown }).inner
    const base = `${e.name}: ${e.message}`
    return inner instanceof Error ? `${base} ← ${inner.name}: ${inner.message}` : base
  }
  if (e && typeof e === 'object' && 'message' in e)
    return String((e as { message: unknown }).message)
  return String(e)
}

export function logError(e: unknown, where = 'app'): void {
  const entry: LoggedError = {
    t: Date.now(),
    msg: describeError(e),
    where,
    stack: e instanceof Error ? e.stack?.slice(0, 600) : undefined,
  }
  try {
    const list = [entry, ...readErrors()].slice(0, MAX)
    localStorage.setItem(KEY, JSON.stringify(list))
  } catch {
    /* storage full — still show the toast */
  }
  console.error(`[${where}]`, e)
  dlog(`ERROR ${entry.msg}`)
  toast(entry.msg.slice(0, 140), 'error')
}

export function initErrorReporting(): void {
  window.addEventListener('error', (ev) => logError(ev.error ?? ev.message, 'window'))
  window.addEventListener('unhandledrejection', (ev) => logError(ev.reason, 'promise'))
}

/** Clears the app's offline cache and service worker (NOT the user's data) and reloads. */
export async function hardReload(): Promise<void> {
  try {
    const regs = (await navigator.serviceWorker?.getRegistrations()) ?? []
    await Promise.all(regs.map((r) => r.unregister()))
    const keys = (await caches?.keys()) ?? []
    await Promise.all(keys.map((k) => caches.delete(k)))
  } finally {
    location.reload()
  }
}
