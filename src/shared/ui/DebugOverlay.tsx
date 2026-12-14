import { useDebug } from '../debug'

/** Small log panel at the top of the screen. It never catches touches (pointer-events: none). */
export function DebugOverlay() {
  const { enabled, lines } = useDebug()
  if (!enabled) return null
  return (
    <div
      className="pointer-events-none fixed inset-x-2 z-[70] rounded-xl bg-black/85 p-2 font-mono text-[10px] leading-tight text-lime-300"
      style={{ top: 'calc(env(safe-area-inset-top) + 64px)' }}
      aria-hidden
    >
      <p className="text-white/70">
        debug · {location.search || 'on'} · {window.innerWidth}×{window.innerHeight}
      </p>
      {lines.length === 0 ? (
        <p>натисни будь-що…</p>
      ) : (
        lines.map((l, i) => (
          <p key={i} className="break-all">
            {l}
          </p>
        ))
      )}
    </div>
  )
}
