import { GripVertical } from 'lucide-react'
import { Reorder, useDragControls } from 'motion/react'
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
}: {
  accounts: Account[]
  renderRow: (a: Account) => ReactNode
}) {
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
          }}
          onEnd={() => void save()}
        >
          {renderRow(a)}
        </Row>
      ))}
    </Reorder.Group>
  )
}

function Row({
  account,
  children,
  onStart,
  onEnd,
}: {
  account: Account
  children: ReactNode
  onStart: () => void
  onEnd: () => void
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
      onDragEnd={() => {
        dragging = false
        setLifted(false)
        justDragged.current = true
        window.setTimeout(() => (justDragged.current = false), 250)
        onEnd()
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
