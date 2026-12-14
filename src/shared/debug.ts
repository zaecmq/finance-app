import { create } from 'zustand'
import type { Dexie, DBCore, DBCoreMutateRequest } from 'dexie'
import i18n from './i18n'
import { toast } from './ui/Toast'

/**
 * Debug overlay ("журнал дій"): enabled with ?debug=1 in the address (or via diagnostics).
 * Logs what element a finger actually lands on, every click, and every database write
 * with its duration — so problems on a real phone can be seen without dev tools.
 */

const KEY = 'debug-overlay'

interface DebugState {
  enabled: boolean
  lines: string[]
  setEnabled: (v: boolean) => void
  push: (line: string) => void
}

export const useDebug = create<DebugState>((set) => ({
  enabled: false,
  lines: [],
  setEnabled: (enabled) => {
    try {
      if (enabled) localStorage.setItem(KEY, '1')
      else localStorage.removeItem(KEY)
    } catch {
      /* ignore */
    }
    set({ enabled })
  },
  push: (line) => set((s) => ({ lines: [...s.lines.slice(-14), line] })),
}))

const stamp = () => {
  const d = new Date()
  return `${String(d.getSeconds()).padStart(2, '0')}.${String(d.getMilliseconds()).padStart(3, '0').slice(0, 2)}`
}

export function dlog(msg: string): void {
  if (!useDebug.getState().enabled) return
  useDebug.getState().push(`${stamp()} ${msg}`)
}

function describe(el: Element | null): string {
  if (!el) return '∅'
  const btn = el.closest('button, a, input, label, [role=dialog]') ?? el
  const text = (btn.getAttribute('aria-label') || (btn as HTMLElement).innerText || '')
    .trim()
    .replace(/\s+/g, ' ')
    .slice(0, 24)
  const cls =
    typeof btn.className === 'string' ? btn.className.split(' ').slice(0, 2).join('.') : ''
  return `${btn.tagName.toLowerCase()}${cls ? '.' + cls : ''}${text ? ` "${text}"` : ''}`
}

let lastBusyWarning = 0
function warnBusy(): void {
  if (Date.now() - lastBusyWarning < 20_000) return
  lastBusyWarning = Date.now()
  toast(i18n.t('diag.dbBusy'), 'error')
}

export function initDebug(db: Dexie): void {
  let enabled = false
  try {
    enabled = new URLSearchParams(location.search).has('debug') || localStorage.getItem(KEY) === '1'
  } catch {
    /* ignore */
  }
  if (enabled) useDebug.getState().setEnabled(true)

  // what is really under the finger (detects invisible layers)
  document.addEventListener(
    'pointerdown',
    (e) => {
      if (!useDebug.getState().enabled) return
      const top = document.elementFromPoint(e.clientX, e.clientY)
      dlog(`↓ ${e.pointerType} ${describe(top)}`)
    },
    true,
  )
  document.addEventListener('click', (e) => dlog(`click ${describe(e.target as Element)}`), true)
  document.addEventListener('pointercancel', () => dlog('pointercancel (scroll?)'), true)

  // time every database write
  db.use({
    stack: 'dbcore',
    name: 'debug-log',
    create(down: DBCore): DBCore {
      return {
        ...down,
        table(name) {
          const table = down.table(name)
          return {
            ...table,
            mutate: async (req: DBCoreMutateRequest) => {
              const debugOn = useDebug.getState().enabled
              const t0 = performance.now()
              if (debugOn) dlog(`db ${req.type} ${name}…`)
              // A write that waits this long means another copy of the app (often a frozen
              // background tab) holds the database. Tell the user how to fix it.
              const slow = setTimeout(() => {
                dlog(`db ${req.type} ${name} STILL WAITING 4s`)
                warnBusy()
              }, 4000)
              try {
                const res = await table.mutate(req)
                if (debugOn)
                  dlog(`db ${req.type} ${name} ok ${Math.round(performance.now() - t0)}ms`)
                return res
              } catch (err) {
                dlog(
                  `db ${req.type} ${name} ERROR ${err instanceof Error ? err.name + ': ' + err.message : String(err)}`,
                )
                throw err
              } finally {
                clearTimeout(slow)
              }
            },
          }
        },
      }
    },
  })
}
