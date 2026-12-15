/**
 * Phone "back" (Android gesture / button, browser back) closes the topmost sheet first,
 * instead of moving the page underneath.
 *
 * Every open sheet adds one history entry (same URL, so the router doesn't notice).
 * - Back pressed → the browser removes that entry → we close the top sheet
 *   (or step back inside it, e.g. from the category grid to the amount).
 * - Sheet closed by a tap (×, backdrop, Save) → we remove its entry ourselves with
 *   history.back() and ignore the popstate that follows.
 * history.back() is asynchronous, so a sheet opened right after another one closed
 * waits with its entry until that pop has happened.
 */
interface Entry {
  id: number
  /** address when the sheet opened */
  url: string
  close: () => void
  /** step back inside the sheet; returns true when it handled the back press */
  back?: () => boolean
}

const stack: Entry[] = []
let nextId = 1
let expectedPops = 0
let pendingPushes = 0
let listening = false
/** the app changed the address while a sheet was open → put it back after the pop */
let restoreUrl: string | null = null
let synthetic = false

const pushEntry = () =>
  window.history.pushState({ ...(window.history.state ?? {}), sheet: true }, '')

function flushPushes() {
  while (expectedPops === 0 && pendingPushes > 0) {
    pendingPushes--
    pushEntry()
  }
}

function onPopState() {
  if (synthetic) return
  if (expectedPops > 0) {
    expectedPops--
    if (expectedPops === 0 && restoreUrl) {
      // e.g. a filter picked inside a sheet: history.back() took the address back with it
      const url = restoreUrl
      restoreUrl = null
      if (window.location.href !== url) {
        window.history.replaceState(window.history.state, '', url)
        synthetic = true
        window.dispatchEvent(new PopStateEvent('popstate', { state: window.history.state }))
        synthetic = false
      }
    }
    flushPushes()
    return
  }
  const top = stack[stack.length - 1]
  if (!top) return
  if (top.back?.()) {
    // stayed open (went back inside it): it needs its history entry again
    pushEntry()
    return
  }
  stack.pop()
  top.close()
}

function listen() {
  if (listening || typeof window === 'undefined') return
  listening = true
  window.addEventListener('popstate', onPopState)
}

/** A sheet opened: remember how to close it and add a history entry. */
export function openBackEntry(close: () => void, back?: () => boolean): number {
  listen()
  const id = nextId++
  stack.push({ id, close, back, url: window.location.href })
  if (expectedPops > 0) pendingPushes++
  else pushEntry()
  return id
}

/** A sheet closed by a tap: drop its history entry (if back hasn't done it already). */
export function closeBackEntry(id: number) {
  const i = stack.findIndex((x) => x.id === id)
  if (i < 0) return // closed by the back gesture: its entry is already gone
  const [entry] = stack.splice(i, 1)
  if (pendingPushes > 0) {
    pendingPushes-- // its entry was never added
    return
  }
  if (window.location.href !== entry.url) restoreUrl = window.location.href
  expectedPops++
  window.history.back()
}
