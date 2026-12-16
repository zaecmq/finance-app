import { Archive, GripVertical } from 'lucide-react'
import { AnimatePresence, motion, Reorder, useDragControls, type PanInfo } from 'motion/react'
import { createPortal } from 'react-dom'
import {
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from 'react'
import { useTranslation } from 'react-i18next'
import { db } from '../../shared/db/db'
import type { Account } from '../../shared/db/types'
import { haptic } from '../../shared/lib/haptic'

const HOLD_MS = 350
const MOVE_TOLERANCE = 8

/** while a row is being dragged the page must not scroll under the finger */
let dragging = false
if (typeof document !== 'undefined')
  document.addEventListener(
    'touchmove',
    (e) => {
      if (dragging) e.preventDefault()
    },
    { passive: false },
  )

/**
 * Accounts in the user's order. Hold a row (or grab the handle) and drag it up or down;
 * the new order is used everywhere (Home, pickers, totals).
 */
export function SortableAccounts({
  accounts,
  renderRow,
  onArchive,
}: {
  accounts: Account[]
  renderRow: (a: Account) => ReactNode
  /** dropped on the "archive" zone that shows up while dragging */
  onArchive?: (a: Account) => void
}) {
  const { t } = useTranslation()
  const zone = useRef<HTMLDivElement>(null)
  const [dragging, setDragging] = useState(false)
  const [over, setOver] = useState(false)
  const overZone = (info: PanInfo) => {
    const r = zone.current?.getBoundingClientRect()
    if (!r) return false
    // the pointer is in page coordinates
    const x = info.point.x - window.scrollX
    const y = info.point.y - window.scrollY
    return x >= r.left - 8 && x <= r.right + 8 && y >= r.top - 16 && y <= r.bottom + 8
  }
  const [items, setItems] = useState(accounts)
  const latest = useRef(items)
  useEffect(() => {
    latest.current = items
  }, [items])
  const busy = useRef(false)

  // follow the database unless a drag is in progress
  useEffect(() => {
    if (!busy.current) setItems(accounts)
  }, [accounts])

  const save = async () => {
    busy.current = false
    await db.transaction('rw', db.accounts, async () => {
      await Promise.all(
        latest.current.map((a, i) =>
          a.order === i ? null : db.accounts.update(a.id, { order: i }),
        ),
      )
    })
  }

  return (
    <Reorder.Group axis="y" values={items} onReorder={setItems} className="flex flex-col">
      {items.map((a) => (
        <Row
          key={a.id}
          account={a}
          onStart={() => {
            busy.current = true
            setDragging(true)
          }}
          onMove={(info) => {
            const o = overZone(info)
            setOver((prev) => {
              if (o && !prev) haptic(15)
              return o
            })
          }}
          onEnd={(info) => {
            setDragging(false)
            setOver(false)
            if (onArchive && overZone(info)) {
              haptic([10, 40, 10])
              onArchive(a)
            }
            void save()
          }}
        >
          {renderRow(a)}
        </Row>
      ))}
      {onArchive &&
        createPortal(
          <AnimatePresence>
            {dragging && (
              <motion.div
                ref={zone}
                initial={{ opacity: 0, y: 24 }}
                animate={{ opacity: 1, y: 0, scale: over ? 1.04 : 1 }}
                exit={{ opacity: 0, y: 24 }}
                className={`fixed inset-x-4 bottom-[calc(env(safe-area-inset-bottom)+96px)] z-40 mx-auto flex min-h-20 max-w-lg items-center justify-center gap-3 rounded-3xl border-2 border-dashed text-sm font-medium backdrop-blur-xl lg:bottom-8 ${
                  over
                    ? 'border-accent bg-accent/25 text-text'
                    : 'border-line bg-surface/85 text-muted'
                }`}
              >
                <Archive size={22} aria-hidden />
                {over ? t('accounts.dropToArchive') : t('accounts.dragToArchive')}
              </motion.div>
            )}
          </AnimatePresence>,
          document.body,
        )}
    </Reorder.Group>
  )
}

function Row({
  account,
  children,
  onStart,
  onMove,
  onEnd,
}: {
  account: Account
  children: ReactNode
  onStart: () => void
  onMove: (info: PanInfo) => void
  onEnd: (info: PanInfo) => void
}) {
  const { t } = useTranslation()
  const controls = useDragControls()
  const timer = useRef<number | undefined>(undefined)
  const origin = useRef<{ x: number; y: number } | null>(null)
  const [lifted, setLifted] = useState(false)
  /** a drag just ended: swallow the click that follows, so the edit sheet does not open */
  const justDragged = useRef(false)

  const begin = (e: PointerEvent) => {
    dragging = true
    setLifted(true)
    haptic(12)
    onStart()
    controls.start(e)
  }

  const cancelHold = () => {
    window.clearTimeout(timer.current)
    timer.current = undefined
    origin.current = null
  }

  const onPointerDown = (e: ReactPointerEvent) => {
    if (e.button !== 0) return
    const native = e.nativeEvent
    origin.current = { x: e.clientX, y: e.clientY }
    timer.current = window.setTimeout(() => {
      timer.current = undefined
      begin(native)
    }, HOLD_MS)
  }

  const onPointerMove = (e: ReactPointerEvent) => {
    // the finger moved before the hold finished → it is a scroll, not a drag
    const o = origin.current
    if (o && timer.current && Math.hypot(e.clientX - o.x, e.clientY - o.y) > MOVE_TOLERANCE)
      cancelHold()
  }

  return (
    <Reorder.Item
      value={account}
      dragListener={false}
      dragControls={controls}
      onDrag={(_, info) => onMove(info)}
      onDragEnd={(_, info) => {
        dragging = false
        setLifted(false)
        justDragged.current = true
        window.setTimeout(() => (justDragged.current = false), 250)
        onEnd(info)
      }}
      className={`relative flex items-center rounded-2xl select-none ${
        lifted ? 'z-10 bg-surface-2 shadow-xl ring-1 ring-accent/50' : ''
      }`}
      style={{ WebkitTouchCallout: 'none' }}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={cancelHold}
      onPointerCancel={cancelHold}
      onContextMenu={(e) => e.preventDefault()}
      onClickCapture={(e) => {
        if (justDragged.current) {
          e.stopPropagation()
          e.preventDefault()
        }
      }}
    >
      <div className="min-w-0 flex-1">{children}</div>
      <button
        type="button"
        aria-label={t('accounts.dragHint')}
        title={t('accounts.dragHint')}
        onPointerDown={(e) => {
          // the handle drags at once, no need to hold
          e.stopPropagation()
          begin(e.nativeEvent)
        }}
        className="grid h-12 w-10 shrink-0 cursor-grab touch-none place-items-center text-muted active:cursor-grabbing"
      >
        <GripVertical size={18} aria-hidden />
      </button>
    </Reorder.Item>
  )
}
