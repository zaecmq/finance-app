import { useEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import { useTranslation } from 'react-i18next'
import { haptic } from '../../shared/lib/haptic'
import { usePrefs } from '../../shared/prefs/store'
import { useAssistant } from '../assistant/AssistantSheet'
import { useHare, type Reaction } from '../hare/store'
import {
  COLS,
  HEAD_TOP,
  ROWS,
  SHOULDER_ROW,
  drawChibi,
  drawDust,
  drawIcon,
  drawStars,
  type DrawOpts,
  type IconId,
} from './sprites'

const PX = 2
const SW = COLS * PX
const SH = ROWS * PX
const H = SH + 22
const HOLD_MS = 350
/** the floating canvas used outside the strip: room around the sprite for arms, stars, icons */
const M = 18
const OW = SW + M * 2
const OH = SH + M * 2
/** the shoulders, from the sprite's top */
const SHOULDER = SHOULDER_ROW * PX
const SPIN_HEAD = Math.PI * 2
const SPIN_DIZZY = Math.PI * 4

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

/** walk: on the strip · held: carried · fall: let go above the strip ·
 *  toLedge → hang → climb: let go below the strip, it grabs the edge and pulls itself up */
type Mode = 'walk' | 'held' | 'fall' | 'toLedge' | 'hang' | 'climb'

/** the head going round: front, turned, back, turned the other way */
const LOOK: { look: number; back?: boolean }[] = [
  { look: 0 },
  { look: 2 },
  { look: 0, back: true },
  { look: -2 },
]

/**
 * The pixel chibi walking along a strip on Home. Reacts to the same events as the hare
 * (income, big expense, hidden sums, night, the assistant's answers).
 * Tap: hop · double tap: the assistant · press and hold: pick it up and carry it anywhere.
 * Let go above the strip → falls (can be thrown), lands with a squash and dust;
 * let go below → grabs the strip's edge and climbs up. Swing it round in circles → its head
 * spins, more → dizzy for a while. "Reduce motion": stands still.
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
    // outside the strip: the sprite's top-left corner on screen, speed
    sx: 0,
    sy: 0,
    vx: 0,
    vy: 0,
    bounced: false,
    // squashed against a wall or the ceiling: frames left, which side (−1 left · 1 right · 0 top)
    wallT: 0,
    wallSide: 0,
    // toLedge / hang / climb
    from: { x: 0, y: 0 },
    phaseT: 0,
    // on the strip after landing
    landT: 0,
    slide: 0,
    // spinning round while carried
    spin: 0,
    lastAngle: null as number | null,
    headSpinT: 0,
    dizzyT: 0,
    // offended after being thrown twice: frames left, times of the recent throws,
    // taps to make up, a look over the shoulder
    sulkT: 0,
    throws: [] as number[],
    sorry: 0,
    glanceT: 0,
    samples: [] as { x: number; y: number; t: number }[],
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

    /** back onto the strip at screen x */
    const settle = (screenX: number) => {
      const s = st.current
      const rect = el.getBoundingClientRect()
      s.x = Math.max(4, Math.min(w - SW - 4, screenX - rect.left))
      s.mode = 'walk'
      fl.style.display = 'none'
    }

    /** a hit against a wall or the ceiling at this speed */
    const bump = (speed: number, side: number) => {
      const s = st.current
      if (speed < 3) return
      s.wallT = 12
      s.wallSide = side
      haptic(speed > 7 ? 24 : 12)
      if (speed > 5) {
        // the head goes round for a moment, then dizzy for a while
        s.headSpinT = 32
        s.dizzyT = Math.max(s.dizzyT, Math.min(420, 160 + speed * 20))
      }
    }

    const frame = () => {
      const s = st.current
      const { skin, hoodie, reaction, hide } = live.current
      const night = new Date().getHours() < 6
      const resting = hide || (reaction === 'idle' && night)
      s.t++
      if (s.headSpinT > 0) s.headSpinT--
      s.spin *= 0.996
      const head: { look: number; back?: boolean } =
        s.headSpinT > 0 ? LOOK[Math.floor(s.t / 4) % 4] : { look: 0 }
      const dizzy = s.dizzyT > 0
      const sulk = s.sulkT > 0
      const base: Omit<DrawOpts, 'x' | 'y' | 'frame'> = {
        skin,
        px: PX,
        hoodie,
        flip: s.dir < 0,
        dizzy,
        angry: sulk && !dizzy,
        look: head.look,
        back: head.back,
      }

      ctx.clearRect(0, 0, w, H)
      ctx.fillStyle = hoodie + '40'
      ctx.fillRect(0, H - 2, w, 1)

      // ---------- outside the strip: carried, falling, climbing ----------
      if (s.mode !== 'walk') {
        const rect = el.getBoundingClientRect()
        const ground = rect.top + H - 2 // the strip's line on screen
        const standTop = ground - SH
        const clampX = (x: number) => Math.max(rect.left + 4, Math.min(rect.right - SW - 4, x))
        let armsTo: number | undefined
        let legs = Math.floor(s.t / 5) % 4

        if (s.mode === 'fall') {
          s.vy += 0.55
          s.sx += s.vx
          s.sy += s.vy
          s.vx *= 0.985
          if (s.sx < 0 || s.sx > window.innerWidth - SW) {
            // hits the side of the screen: squashes, bounces off, and gets dizzy if hard
            bump(Math.abs(s.vx), s.sx < 0 ? -1 : 1)
            s.vx *= -0.5
            s.sx = Math.max(0, Math.min(window.innerWidth - SW, s.sx))
          }
          if (s.sy < 0 && s.vy < 0) {
            // the ceiling
            bump(-s.vy, 0)
            s.vy *= -0.4
            s.sy = 0
          }
          if (s.sy >= standTop && s.vy > 0) {
            if (s.vy > 9 && !s.bounced) {
              // a hard landing bounces once
              s.bounced = true
              s.sy = standTop
              s.vy = -s.vy * 0.32
              haptic(10)
            } else {
              const vx = s.vx
              settle(clampX(s.sx))
              s.landT = 16
              s.slide = Math.abs(vx) > 2 ? Math.max(-6, Math.min(6, vx)) : 0
              s.pause = 40
              haptic(14)
            }
          }
        } else if (s.mode === 'toLedge') {
          // a quick hop up to just under the edge
          s.phaseT++
          const k = Math.min(1, s.phaseT / 16)
          const tx = clampX(s.from.x)
          const ty = ground + 6
          s.sx = s.from.x + (tx - s.from.x) * k
          s.sy = s.from.y + (ty - s.from.y) * k - Math.sin(k * Math.PI) * 14
          armsTo = k > 0.7 ? ground - s.sy : undefined
          if (k >= 1) {
            s.mode = 'hang'
            s.phaseT = 0
            haptic(8)
          }
        } else if (s.mode === 'hang') {
          // hanging on by the paws, legs kicking, swinging a little
          s.phaseT++
          s.sx = clampX(s.sx) + Math.sin(s.phaseT / 6) * 0.6
          s.sy = ground + 6
          armsTo = ground - s.sy
          legs = Math.floor(s.t / 4) % 4
          if (s.phaseT > 34) {
            s.mode = 'climb'
            s.phaseT = 0
          }
        } else if (s.mode === 'climb') {
          // pulls itself up over the edge
          s.phaseT++
          const k = Math.min(1, s.phaseT / 40)
          const ease = k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2
          s.sy = ground + 6 + (standTop - (ground + 6)) * ease
          if (s.sy + SHOULDER > ground) armsTo = ground - s.sy
          legs = Math.floor(s.t / 6) % 4
          if (k >= 1) {
            settle(s.sx)
            s.jumpLeft = 1
            s.jumpT = 0
            s.icon = 'note'
            s.iconT = 80
            s.pause = 50
          }
        }

        if ((s.mode as Mode) !== 'walk') {
          fl.style.display = 'block'
          fl.style.transform = `translate(${Math.round(s.sx - M)}px, ${Math.round(s.sy - M)}px)`
          fctx.clearRect(0, 0, OW, OH)
          if (s.wallT > 0) {
            // flattened against what it hit, springing back
            const k = s.wallT / 12
            const ax = s.wallSide < 0 ? M : s.wallSide > 0 ? M + SW : M + SW / 2
            const ay = s.wallSide === 0 ? M : M + SH
            const sx = s.wallSide === 0 ? 1 + 0.12 * k : 1 - 0.3 * k
            const sy = s.wallSide === 0 ? 1 - 0.25 * k : 1 + 0.08 * k
            fctx.save()
            fctx.translate(ax, ay)
            fctx.scale(sx, sy)
            fctx.translate(-ax, -ay)
            drawChibi(fctx, { ...base, frame: legs, x: M, y: M, armsTo })
            fctx.restore()
            s.wallT--
          } else drawChibi(fctx, { ...base, frame: legs, x: M, y: M, armsTo })
          if (dizzy || s.headSpinT > 0) drawStars(fctx, M + SW / 2 - 6, M + HEAD_TOP * PX, s.t, 2)
          if (s.mode === 'held' && !dizzy && s.headSpinT === 0)
            drawIcon(fctx, 'bang', OW - 16, 2, 2)
        }
        raf = requestAnimationFrame(frame)
        return
      }

      // ---------- on the strip ----------
      const act = ACT[reaction]
      // offended: stands with its back turned, now and then glaring over its shoulder
      const sulking = sulk && !dizzy && s.landT === 0
      if (s.sulkT > 0) {
        s.sulkT--
        if (s.sulkT === 0) {
          s.throws = []
          s.sorry = 0
        }
      }
      if (s.glanceT > 0) s.glanceT--
      const glance = sulking && (s.glanceT > 0 || s.sulkT % 300 < 60)
      const still =
        reduce || resting || sulking || s.pause > 0 || act.stop || !!s.press || s.landT > 0
      if (s.pause > 0) s.pause--
      if (s.dizzyT > 0) s.dizzyT--
      if (s.slide) {
        // skids a bit after being thrown sideways
        s.x = Math.max(4, Math.min(w - SW - 4, s.x + s.slide))
        s.slide *= 0.85
        if (Math.abs(s.slide) < 0.2) s.slide = 0
      }
      if (!still) {
        // dizzy: wobbles about, changing its mind
        const speed = dizzy ? 0.3 : 0.45
        if (dizzy && s.t % 24 === 0 && Math.random() < 0.6) s.dir *= -1
        s.x += s.dir * speed
        if (s.x < 4) s.dir = 1
        if (s.x > w - SW - 4) s.dir = -1
        if (!dizzy && Math.random() < 0.003) s.pause = 80 + Math.random() * 120
        if (!dizzy && Math.random() < 0.0015) s.dir *= -1
      }
      let jy = 0
      if (s.jumpLeft > 0 && !reduce && s.landT === 0) {
        s.jumpT++
        jy = -Math.sin((s.jumpT / 22) * Math.PI) * 14
        if (s.jumpT >= 22) {
          s.jumpLeft--
          s.jumpT = 0
        }
      }
      const walkFrame = still ? 1 : Math.floor(s.t / (dizzy ? 12 : 9)) % 4
      // a little up on each step (a foot lifted)
      const bob = !still && walkFrame % 2 === 0 ? -PX : 0
      const y = H - 2 - SH + bob + jy
      const closed = hide || (resting && night) || !!act.closed
      const blink = !closed && !dizzy && s.t % 240 > 232
      const squash = s.landT > 6 || !!s.press
      if (s.landT > 0) {
        drawDust(ctx, s.x + SW / 2, H - 2, 16 - s.landT, 2)
        s.landT--
      }
      drawChibi(ctx, {
        ...base,
        frame: walkFrame,
        eyesClosed: (closed || blink) && !dizzy,
        x: s.x + (dizzy ? Math.round(Math.sin(s.t / 5)) : 0),
        y,
        squash,
        // looks where it walks (the sprite is mirrored when walking left)
        look: head.look || head.back ? head.look : still || dizzy ? 0 : 1,
        back: head.back || (sulking && !glance),
        angry: sulking && glance,
      })
      if (handle.current) handle.current.style.transform = `translateX(${Math.round(s.x)}px)`
      if (dizzy) drawStars(ctx, s.x + SW / 2 - 6, y + HEAD_TOP * PX, s.t, 2)
      const icon = s.iconT > 0 ? s.icon : resting && night && !hide ? 'z' : null
      if (s.iconT > 0) s.iconT--
      if (sulking && (s.iconT === 0 || s.icon === 'anger')) {
        // the anger mark pulses
        const k = s.t % 40 < 20 ? 2 : 3
        drawIcon(ctx, 'anger', s.x + SW - 14, y + PX * 13, k)
      } else if (icon && !dizzy) {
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

  // ---------- touch: tap / double tap / hold, carry, spin, throw ----------
  const pickUp = () => {
    const s = st.current
    if (!s.press) return
    s.mode = 'held'
    s.sx = s.press.x - SW / 2
    s.sy = s.press.y - 10
    s.samples = [{ x: s.press.x, y: s.press.y, t: performance.now() }]
    s.spin = 0
    s.lastAngle = null
    s.wallT = 0
    s.press = null
    haptic(20)
  }

  const drop = () => {
    const s = st.current
    const el = canvas.current
    if (!el) return
    const rect = el.getBoundingClientRect()
    const ground = rect.top + H - 2
    // speed of the finger over the last moment → a throw
    const now = performance.now()
    const recent = s.samples.filter((p) => now - p.t < 120)
    const first = recent[0]
    const last = recent[recent.length - 1]
    const dt = first && last && last.t > first.t ? last.t - first.t : 0
    s.vx = dt ? Math.max(-14, Math.min(14, ((last.x - first.x) / dt) * 16)) : 0
    s.vy = dt ? Math.max(-16, Math.min(10, ((last.y - first.y) / dt) * 16)) : 0
    s.bounced = false
    if (Math.abs(s.spin) > SPIN_DIZZY) s.dizzyT = 360
    // thrown (not just put down): twice within a minute and a half → offended
    if (Math.hypot(s.vx, s.vy) > 5) {
      const t = Date.now()
      s.throws = [...s.throws.filter((x) => t - x < 90_000), t]
      if (s.throws.length >= 2) {
        s.sulkT = Math.max(s.sulkT, 1500)
        s.sorry = 0
      }
    }
    if (s.sy > ground - SH + PX * 4) {
      // let go below the strip: hop up and grab its edge
      s.from = { x: s.sx, y: s.sy }
      s.phaseT = 0
      s.mode = 'toLedge'
    } else {
      s.mode = 'fall'
    }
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
      const dx = e.clientX - (s.sx + SW / 2)
      const dy = e.clientY - (s.sy + 10)
      if (dx) s.dir = dx < 0 ? -1 : 1
      // going round in circles: add up how much the direction of movement turns
      if (Math.hypot(dx, dy) > 3) {
        const a = Math.atan2(dy, dx)
        if (s.lastAngle !== null) {
          let d = a - s.lastAngle
          if (d > Math.PI) d -= Math.PI * 2
          if (d < -Math.PI) d += Math.PI * 2
          s.spin += d
          if (Math.abs(s.spin) > SPIN_HEAD) s.headSpinT = 40
          if (Math.abs(s.spin) > SPIN_DIZZY) s.dizzyT = 360
        }
        s.lastAngle = a
      }
      s.sx = e.clientX - SW / 2
      s.sy = e.clientY - 10
      s.samples.push({ x: e.clientX, y: e.clientY, t: performance.now() })
      if (s.samples.length > 8) s.samples.shift()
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
    if (s.sulkT > 0) {
      // offended: every tap is a 'sorry'; three and it makes up
      s.sorry++
      if (s.sorry >= 3) {
        s.sulkT = 0
        s.sorry = 0
        s.throws = []
        s.jumpLeft = 2
        s.jumpT = 0
        s.icon = 'heart'
        s.iconT = 120
        haptic(20)
      } else {
        s.glanceT = 45
        s.icon = 'anger'
        s.iconT = 45
      }
      return
    }
    const now = Date.now()
    // a double tap opens the assistant (unless it's turned off: then it's just two hops)
    if (now - s.lastTap < 400 && usePrefs.getState().assistant) {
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
