import { useEffect, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { haptic } from '../../shared/lib/haptic'
import { usePrefs } from '../../shared/prefs/store'
import { useAssistant } from '../assistant/AssistantSheet'
import { useHare, type Reaction } from '../hare/store'
import { COLS, ROWS, drawChibi, drawIcon, type IconId } from './sprites'

const PX = 4
const H = ROWS * PX + 22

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

/**
 * The pixel chibi walking along a strip on Home. Reacts to the same events as the hare
 * (income, big expense, hidden sums, night, the assistant's answers). Tap: hop; double tap:
 * the assistant. Respects "reduce motion" (stands still).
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
    closed: false,
    lastTap: 0,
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
    if (!el) return
    const ctx = el.getContext('2d')
    if (!ctx) return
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
    const ro = new ResizeObserver(fit)
    ro.observe(el)
    const spriteW = COLS * PX
    const frame = () => {
      const s = st.current
      const { skin, hoodie, reaction, hide } = live.current
      const night = new Date().getHours() < 6
      const resting = hide || (reaction === 'idle' && night)
      s.t++
      ctx.clearRect(0, 0, w, H)
      // ground
      ctx.fillStyle = hoodie + '40'
      ctx.fillRect(0, H - 2, w, 1)

      const act = ACT[reaction]
      const still = reduce || resting || s.pause > 0 || act.stop
      if (s.pause > 0) s.pause--
      if (!still) {
        s.x += s.dir * 0.45
        if (s.x < 4) s.dir = 1
        if (s.x > w - spriteW - 4) s.dir = -1
        // sometimes stop for a bit, sometimes turn round
        if (Math.random() < 0.003) s.pause = 80 + Math.random() * 120
        if (Math.random() < 0.0015) s.dir *= -1
      }
      let jy = 0
      if (s.jumpLeft > 0 && !reduce) {
        s.jumpT++
        jy = -Math.sin((s.jumpT / 22) * Math.PI) * 12
        if (s.jumpT >= 22) {
          s.jumpLeft--
          s.jumpT = 0
        }
      }
      const walkFrame = still ? 0 : Math.floor(s.t / 9) % 2
      const bob = !still && walkFrame ? -1 : 0
      const y = H - 2 - ROWS * PX + bob + jy
      const closed = hide || (resting && night) || !!act.closed
      // blink now and then
      const blink = !closed && s.t % 240 > 232
      drawChibi(ctx, {
        skin,
        frame: walkFrame,
        eyesClosed: closed || blink,
        x: s.x,
        y,
        px: PX,
        flip: s.dir < 0,
        hoodie,
      })
      const icon = s.iconT > 0 ? s.icon : resting && night && !hide ? 'z' : null
      if (s.iconT > 0) s.iconT--
      if (icon) {
        const float = s.iconT > 0 ? (150 - s.iconT) / 25 : (s.t % 90) / 30
        drawIcon(ctx, icon, s.x + spriteW - 6, y - 12 - float, 2)
      }
      raf = requestAnimationFrame(frame)
    }
    raf = requestAnimationFrame(frame)
    return () => {
      cancelAnimationFrame(raf)
      ro.disconnect()
    }
  }, [])

  const onTap = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const s = st.current
    const rect = e.currentTarget.getBoundingClientRect()
    const x = e.clientX - rect.left
    // only taps on (or near) the chibi count
    if (x < s.x - 16 || x > s.x + COLS * PX + 16) return
    haptic(8)
    const now = Date.now()
    if (now - s.lastTap < 350) {
      s.lastTap = 0
      showAssistant()
      return
    }
    s.lastTap = now
    s.jumpLeft = 1
    s.jumpT = 0
    s.icon = 'heart'
    s.iconT = 90
  }

  return (
    <canvas
      ref={canvas}
      onPointerUp={onTap}
      role="img"
      aria-label={t('chibi.aria')}
      className="block w-full touch-manipulation"
      style={{ height: H, imageRendering: 'pixelated' }}
    />
  )
}
