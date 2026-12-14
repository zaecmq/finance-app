import { Bug, ChevronUp } from 'lucide-react'
import { useState } from 'react'
import { useDebug } from '../debug'

const KEY = 'debug-overlay-open'

const readOpen = () => {
  try {
    return localStorage.getItem(KEY) === '1'
  } catch {
    return false
  }
}

/**
 * Collapsible action log. Collapsed by default: a small 🐞 button in the corner
 * (turns red after an error or a stuck database write). Tap it to expand / collapse.
 * The log panel itself never catches touches.
 */
export function DebugOverlay() {
  const { enabled, lines } = useDebug()
  const [open, setOpen] = useState(readOpen)
  if (!enabled) return null

  const toggle = () => {
    const next = !open
    setOpen(next)
    try {
      localStorage.setItem(KEY, next ? '1' : '0')
    } catch {
      /* ignore */
    }
  }

  const alarm = lines.some((l) => /ERROR|STILL WAITING/.test(l))
  const top = 'calc(env(safe-area-inset-top) + 8px)'

  return (
    <>
      <button
        type="button"
        onClick={toggle}
        aria-label={open ? 'Сховати журнал' : 'Показати журнал'}
        className={`fixed left-2 z-[71] flex h-9 items-center gap-1 rounded-full px-2.5 text-xs font-semibold shadow-lg ring-1 ${
          alarm ? 'bg-expense text-white ring-expense' : 'bg-black/80 text-lime-300 ring-white/15'
        }`}
        style={{ top }}
      >
        {open ? <ChevronUp size={16} /> : <Bug size={16} />}
        {!open && lines.length > 0 && <span>{lines.length}</span>}
      </button>
      {open && (
        <div
          className="pointer-events-none fixed inset-x-2 z-[70] max-h-[40vh] overflow-hidden rounded-xl bg-black/85 p-2 pt-11 font-mono text-[10px] leading-tight text-lime-300"
          style={{ top }}
          aria-hidden
        >
          <p className="text-white/70">
            debug · {window.innerWidth}×{window.innerHeight}
          </p>
          {lines.length === 0 ? (
            <p>натисни будь-що…</p>
          ) : (
            lines.map((l, i) => (
              <p key={i} className={`break-all ${/ERROR|STILL/.test(l) ? 'text-red-400' : ''}`}>
                {l}
              </p>
            ))
          )}
        </div>
      )}
    </>
  )
}
