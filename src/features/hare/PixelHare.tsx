import { useEffect, useRef } from 'react'
import { usePrefs } from '../../shared/prefs/store'
import type { SkinId } from '../chibi/sprites'
import { gridOf, renderHare } from './pixelHare'
import type { Reaction } from './store'

const BOUNCE: Partial<Record<Reaction, number>> = {
  happy: 2,
  celebrate: 3,
  love: 2,
  surprised: 1,
  wave: 1,
}

/**
 * The assistant as pixel art — the bust of the chibi picked in Settings → Appearance. Blinks, twitches an ear, bobs while idle;
 * plays the reaction it is given (the frame changes ~8 times a second).
 */
export function PixelHare({
  reaction,
  tick = 0,
  size = 64,
  className,
  skin: skinProp,
}: {
  reaction: Reaction
  tick?: number
  size?: number
  className?: string
  /** which character; by default the one picked in the settings */
  skin?: SkinId
}) {
  const ref = useRef<HTMLCanvasElement>(null)
  const hoodie = usePrefs((s) => s.accentBase)
  const picked = usePrefs((s) => s.chibiSkin)
  const skin = skinProp ?? picked
  const live = useRef({ reaction, hoodie, skin, started: 0 })

  useEffect(() => {
    live.current = { reaction, hoodie, skin, started: Date.now() }
  }, [reaction, hoodie, skin, tick])

  useEffect(() => {
    const el = ref.current
    const ctx = el?.getContext('2d')
    if (!el || !ctx) return
    const dpr = Math.min(3, window.devicePixelRatio || 1)
    const px = Math.round(size * dpr)
    el.width = px
    el.height = px
    // small sizes (list icons): just the head and shoulders
    const icon = size < 64
    const GRID = gridOf(icon)
    const cell = px / GRID
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    let step = 0
    let nextBlink = Date.now() + 2500
    let blinkUntil = 0
    let twitchUntil = 0
    const draw = () => {
      if (document.visibilityState !== 'visible') return
      const now = Date.now()
      const { reaction, hoodie, skin, started } = live.current
      step++
      if (now > nextBlink) {
        blinkUntil = now + 140
        nextBlink = now + 2500 + Math.random() * 3000
      }
      if (reaction === 'idle' && Math.random() < 0.01) twitchUntil = now + 300
      const cells = renderHare({
        skin,
        reaction,
        step: reduce ? 0 : step,
        blink: now < blinkUntil,
        twitch: now < twitchUntil,
        hoodie,
        icon,
      })
      // a few hops right after a happy reaction, a slow breath otherwise
      const since = now - started
      const hop = BOUNCE[reaction] ?? 0
      let dy = 0
      if (!reduce) {
        if (hop && since < hop * 360)
          dy = -Math.round(Math.abs(Math.sin((since / 360) * Math.PI)) * 3)
        else if (reaction === 'idle') dy = Math.floor(step / 8) % 2
      }
      ctx.clearRect(0, 0, px, px)
      for (let y = 0; y < GRID; y++)
        for (let x = 0; x < GRID; x++) {
          const c = cells[y * GRID + x]
          if (!c) continue
          ctx.fillStyle = c
          const X = Math.round(x * cell)
          const Y = Math.round((y + dy) * cell)
          ctx.fillRect(X, Y, Math.round((x + 1) * cell) - X, Math.round((y + dy + 1) * cell) - Y)
        }
    }
    draw()
    const id = setInterval(draw, 125)
    return () => clearInterval(id)
  }, [size])

  return (
    <canvas
      ref={ref}
      aria-hidden
      className={className}
      style={{ width: size, height: size, imageRendering: 'pixelated' }}
    />
  )
}
