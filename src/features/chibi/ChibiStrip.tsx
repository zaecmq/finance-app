import { useEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import { useTranslation } from 'react-i18next'
import { haptic } from '../../shared/lib/haptic'
import { usePrefs } from '../../shared/prefs/store'
import { useAssistant } from '../assistant/AssistantSheet'
import { useHare, type Reaction } from '../hare/store'
import { COLS, ROWS, drawChibi, drawIcon, type IconId } from './sprites'

const PX = 4
const SW = COLS * PX
const SH = ROWS * PX
const H = SH + 22
const HOLD_MS = 350
/** the floating canvas used while the chibi is carried around (a bit of room for icons) */
const OW = SW + 24
const OH = SH + 24

/** what the chibi does for each reaction the hare store can give */
const ACT: Record<Reaction, { stop: boolean; jump: number; icon?: IconId; closed?: boolean }> = {
  idle: { stop: false, jump: 0 },
  wave: { stop: true, jump: 1, icon: 'note' },
  happy: { stop: false, jump: 1, icon: 'heart' },
  celebrate: { stop: true, jump: 3, icon: 'heart' },
  thinking: { stop: true, jump: 0, icon: 'dots' },
  explain: { stop: true, jump: 0, icon: 'note' },
  worried: { stop: true, jump: 0, icon: 'drop' },
  sad: { stop: true, jump: 0, icon: 'drop', closed: true },
  surprised: { stop: true, jump: 1, icon: 'bang' },
  shy: { stop: true, jump: 0, closed: true },
  sleepy: { stop: true, jump: 0, icon: 'z', closed: true },
  love: { stop: true, jump: 2, icon: 'heart' },
}

type Mode = 'walk' | 'held' | 'fall'

/**
 * The pixel chibi walking along a strip on Home. Reacts to the same events as the hare
 * (income, big expense, hidden sums, night, the assistant's answers).
 * Tap: hop · double tap: the assistant · press and hold: pick it up and carry it anywhere;
 * let go and it drops back onto the strip. "Reduce motion": stands still.
 */
export function ChibiStrip() {
  const { t } = useTranslation()
  const skin = usePrefs((s) => s.chibiSkin)
  const hoodie = usePrefs((s) => s.accentBase)
  const hide = usePrefs((s) => s.hideAmounts)
  const reaction = useHare((s) => s.reaction)
  const tick = useHare((s) => s.tick)
  const showAssistant = useAssistant((s) => s.show)
  const canvas = useRef<HTMLCanvasElement>(null)
  const handle = useRef<HTMLDivElement>(null)
  const floating = useRef<HTMLCanvasElement>(null)
  // all the moving state lives in a ref: drawing runs outside React
  const st = useRef({
    x: 20,
    dir: 1,
    t: 0,
    pause: 0,
    jumpLeft: 0,
    jumpT: 0,
    icon: null as IconId | null,
    iconT: 0,
    lastTap: 0,
    mode: 'walk' as Mode,
    // carried: the finger on screen; falling: from → to
    px: 0,
    py: 0,
    fall: { x0: 0, y0: 0, x1: 0, y1: 0, t: 0 },
    press: null as null | { x: number; y: number; timer: number },
  })
  const live = useRef({ skin, hoodie, reaction, hide })
  useEffect(() => {
    live.current = { skin, hoodie, reaction, hide }
  }, [skin, hoodie, reaction, hide])

  // a new reaction → play it
  useEffect(() => {
    const a = ACT[reaction]
    const s = st.current
    if (a.jump) {
      s.jumpLeft = a.jump
      s.jumpT = 0
    }
    if (a.icon) {
      s.icon = a.icon
      s.iconT = 150
    }
    if (a.stop) s.pause = Math.max(s.pause, 150)
  }, [reaction, tick])

  useEffect(() => {
    const el = canvas.current
    const fl = floating.current
    const ctx = el?.getContext('2d')
    const fctx = fl?.getContext('2d')
    if (!el || !ctx || !fl || !fctx) return
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    let raf = 0
    let w = 0
    const dpr = Math.min(3, window.devicePixelRatio || 1)
    const fit = () => {
      w = el.clientWidth
      el.width = Math.round(w * dpr)
      el.height = Math.round(H * dpr)
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      ctx.imageSmoothingEnabled = false
    }
    fit()
    fl.width = Math.round(OW * dpr)
    fl.height = Math.round(OH * dpr)
    fctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    fctx.imageSmoothingEnabled = false
    const ro = new ResizeObserver(fit)
    ro.observe(el)

    const frame = () => {
      const s = st.current
      const { skin, hoodie, reaction, hide } = live.current
      const night = new Date().getHours() < 6
      const resting = hide || (reaction === 'idle' && night)
      s.t++
      ctx.clearRect(0, 0, w, H)
      ctx.fillStyle = hoodie + '40'
      ctx.fillRect(0, H - 2, w, 1)

      if (s.mode !== 'walk') {
        // carried or falling: drawn on the floating canvas, the strip stays empty
        let x = s.px
        let y = s.py
        if (s.mode === 'fall') {
          s.fall.t = Math.min(1, s.fall.t + 1 / 20)
          x = s.fall.x0 + (s.fall.x1 - s.fall.x0) * s.fall.t
          y = s.fall.y0 + (s.fall.y1 - s.fall.y0) * s.fall.t * s.fall.t
          if (s.fall.t >= 1) {
            // landed: back on the strip with a little bounce
            const rect = el.getBoundingClientRect()
            s.x = Math.max(4, Math.min(w - SW - 4, s.fall.x1 - rect.left - SW / 2))
            s.mode = 'walk'
            s.jumpLeft = 1
            s.jumpT = 0
            s.icon = 'bang'
            s.iconT = 70
            s.pause = 60
            fl.style.display = 'none'
            haptic(12)
          }
        }
        if (s.mode !== 'walk') {
          fl.style.display = 'block'
          fl.style.transform = `translate(${Math.round(x - OW / 2)}px, ${Math.round(y - 16)}px)`
          fctx.clearRect(0, 0, OW, OH)
          drawChibi(fctx, {
            skin,
            // legs kick while it hangs in the air
            frame: Math.floor(s.t / 5) % 2,
            x: (OW - SW) / 2,
            y: 12,
            px: PX,
            flip: s.dir < 0,
            hoodie,
          })
          if (s.mode === 'held') drawIcon(fctx, 'bang', OW - 14, 2, 2)
        }
        raf = requestAnimationFrame(frame)
        return
      }

      const act = ACT[reaction]
      const still = reduce || resting || s.pause > 0 || act.stop || !!s.press
      if (s.pause > 0) s.pause--
      if (!still) {
        s.x += s.dir * 0.45
        if (s.x < 4) s.dir = 1
        if (s.x > w - SW - 4) s.dir = -1
        // sometimes stop for a bit, sometimes turn round
        if (Math.random() < 0.003) s.pause = 80 + Math.random() * 120
        if (Math.random() < 0.0015) s.dir *= -1
      }
      let jy = 0
      if (s.jumpLeft > 0 && !reduce) {
        s.jumpT++
        jy = -Math.sin((s.jumpT / 22) * Math.PI) * 14
        if (s.jumpT >= 22) {
          s.jumpLeft--
          s.jumpT = 0
        }
      }
      const walkFrame = still ? 0 : Math.floor(s.t / 9) % 2
      const bob = !still && walkFrame ? -1 : 0
      const y = H - 2 - SH + bob + jy
      const closed = hide || (resting && night) || !!act.closed
      const blink = !closed && s.t % 240 > 232
      drawChibi(ctx, {
        skin,
        frame: walkFrame,
        eyesClosed: closed || blink,
        x: s.x,
        // pressed: squashed a little, so it's clear something is about to happen
        y: s.press ? y + 2 : y,
        px: PX,
        flip: s.dir < 0,
        hoodie,
      })
      if (handle.current) handle.current.style.transform = `translateX(${Math.round(s.x)}px)`
      const icon = s.iconT > 0 ? s.icon : resting && night && !hide ? 'z' : null
      if (s.iconT > 0) s.iconT--
      if (icon) {
        const float = s.iconT > 0 ? (150 - s.iconT) / 25 : (s.t % 90) / 30
        drawIcon(ctx, icon, s.x + SW - 6, y - 12 - float, 2)
      }
      raf = requestAnimationFrame(frame)
    }
    raf = requestAnimationFrame(frame)
    return () => {
      cancelAnimationFrame(raf)
      ro.disconnect()
    }
  }, [])

  // ---------- touch: tap / double tap / hold and carry ----------
  const pickUp = () => {
    const s = st.current
    if (!s.press) return
    s.mode = 'held'
    s.px = s.press.x
    s.py = s.press.y
    s.press = null
    haptic(20)
  }

  const drop = () => {
    const s = st.current
    const el = canvas.current
    if (!el) return
    const rect = el.getBoundingClientRect()
    const x1 = Math.max(rect.left + SW / 2 + 4, Math.min(rect.right - SW / 2 - 4, s.px))
    s.fall = { x0: s.px, y0: s.py, x1, y1: rect.top + H - 2 - SH + 4, t: 0 }
    s.mode = 'fall'
  }

  const onDown = (e: React.PointerEvent<HTMLDivElement>) => {
    const s = st.current
    if (s.mode !== 'walk') return
    e.currentTarget.setPointerCapture(e.pointerId)
    s.press = { x: e.clientX, y: e.clientY, timer: window.setTimeout(pickUp, HOLD_MS) }
  }

  const onMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const s = st.current
    if (s.mode === 'held') {
      if (e.clientX !== s.px) s.dir = e.clientX < s.px ? -1 : 1
      s.px = e.clientX
      s.py = e.clientY
      return
    }
    // moved before the hold time → neither a pick-up nor a tap
    if (s.press && Math.hypot(e.clientX - s.press.x, e.clientY - s.press.y) > 10) {
      clearTimeout(s.press.timer)
      s.press = null
    }
  }

  const onUp = () => {
    const s = st.current
    if (s.mode === 'held') {
      drop()
      return
    }
    if (!s.press) return
    clearTimeout(s.press.timer)
    s.press = null
    haptic(8)
    const now = Date.now()
    if (now - s.lastTap < 400) {
      s.lastTap = 0
      // a moment later: the click that follows this tap must not land on the chat's
      // backdrop that appears under the finger (it would close the chat at once)
      window.setTimeout(showAssistant, 300)
      return
    }
    s.lastTap = now
    s.jumpLeft = 1
    s.jumpT = 0
    s.icon = 'heart'
    s.iconT = 90
  }

  const onCancel = () => {
    const s = st.current
    if (s.press) clearTimeout(s.press.timer)
    s.press = null
    if (s.mode === 'held') drop()
  }

  return (
    <div className="relative" style={{ height: H }}>
      <canvas
        ref={canvas}
        role="img"
        aria-label={t('chibi.aria')}
        className="block w-full"
        style={{ height: H, imageRendering: 'pixelated' }}
      />
      {/* the touch area follows the chibi; it doesn't scroll the page, so it can be held and carried */}
      <div
        ref={handle}
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={onCancel}
        onContextMenu={(e) => e.preventDefault()}
        onClick={(e) => e.preventDefault()}
        className="absolute bottom-0 left-0 cursor-grab touch-none select-none"
        style={{ width: SW, height: SH + 16, WebkitTouchCallout: 'none' }}
      />
      {createPortal(
        <canvas
          ref={floating}
          aria-hidden
          className="pointer-events-none fixed top-0 left-0 z-[70]"
          style={{ width: OW, height: OH, display: 'none', imageRendering: 'pixelated' }}
        />,
        document.body,
      )}
    </div>
  )
}
