import type { Reaction } from './store'
import { mix } from '../chibi/sprites'

/**
 * The assistant as detailed pixel art: a 40×40 grid built from shapes (ears, head, hood,
 * muzzle, paws) that are rasterised cell by cell, shaded (light top-left, shade bottom-right)
 * and outlined. Expressions swap the eyes, brows, mouth, ears and paws.
 */
export const GRID = 40
const OX = 4
const OY = 6

const C = {
  outline: '#2a1f4a',
  fur: '#c4b5fd',
  furShade: '#a78bfa',
  furLight: '#ede9fe',
  muzzle: '#f5f3ff',
  inner: '#f9a8d4',
  innerShade: '#f472b6',
  eye: '#1e1b2e',
  white: '#ffffff',
  nose: '#f472b6',
  mouth: '#4a1d3a',
  tongue: '#fb7185',
  blush: '#fbcfe8',
  blushStrong: '#f9a8d4',
  brow: '#7c6bc4',
  tear: '#60a5fa',
  yellow: '#facc15',
  heart: '#f472b6',
  grey: '#a1a1aa',
}

export interface HareFrame {
  reaction: Reaction
  /** 0..n animation step (waving paw, floating icons) */
  step: number
  blink: boolean
  /** twitch one ear now and then */
  twitch: boolean
  /** hoodie colour (accent) */
  hoodie: string
}

type Cell = string | null

function ellipse(cx: number, cy: number, rx: number, ry: number, angle = 0) {
  const cos = Math.cos(angle)
  const sin = Math.sin(angle)
  return (x: number, y: number) => {
    const dx = x + 0.5 - cx
    const dy = y + 0.5 - cy
    const u = (dx * cos + dy * sin) / rx
    const v = (-dx * sin + dy * cos) / ry
    return { inside: u * u + v * v <= 1, u, v }
  }
}

export function renderHare(f: HareFrame): Cell[] {
  const g: Cell[] = new Array(GRID * GRID).fill(null)
  const set = (x: number, y: number, c: string) => {
    const X = Math.round(x + OX)
    const Y = Math.round(y + OY)
    if (X >= 0 && Y >= 0 && X < GRID && Y < GRID) g[Y * GRID + X] = c
  }
  /** fill a shape with light / base / shade by where the cell sits inside it */
  const fill = (
    shape: ReturnType<typeof ellipse>,
    base: string,
    shade: string,
    light?: string,
    only?: (x: number, y: number) => boolean,
  ) => {
    for (let y = -OY; y < GRID - OY; y++)
      for (let x = -OX; x < GRID - OX; x++) {
        const s = shape(x, y)
        if (!s.inside || (only && !only(x, y))) continue
        const k = s.u * 0.6 + s.v * 0.8
        set(x, y, k > 0.55 ? shade : light && k < -0.7 ? light : base)
      }
  }
  const r = f.reaction
  const hood = f.hoodie
  const hoodShade = mix(hood, '#000000', 0.3)
  const hoodLight = mix(hood, '#ffffff', 0.25)

  // ---------- ears ----------
  const droop = r === 'sad' || r === 'sleepy' || r === 'worried'
  const tall = r === 'surprised' || r === 'celebrate'
  const earL = droop
    ? { cx: 7, cy: 12, a: -1.05 }
    : { cx: 11, cy: tall ? 7 : 8.5, a: tall ? -0.05 : -0.18 }
  const earR = droop
    ? { cx: 25, cy: 12, a: 1.05 }
    : { cx: 21, cy: tall ? 7 : 8.5, a: f.twitch ? 0.55 : tall ? 0.05 : 0.18 }
  for (const e of [earL, earR]) {
    fill(ellipse(e.cx, e.cy, 3.3, 8.6, e.a), C.fur, C.furShade, C.furLight)
    fill(ellipse(e.cx + Math.sin(e.a) * 0.6, e.cy + 1, 1.5, 6, e.a), C.inner, C.innerShade)
  }

  // ---------- hood around the neck, then the hoodie ----------
  fill(ellipse(16, 21, 12.5, 11), hoodShade, hoodShade, undefined, (_x, y) => y > 19)
  fill(ellipse(16, 34.5, 12, 7.5), hood, hoodShade, hoodLight)
  // strings
  for (const sx of [13, 19]) for (let y = 29; y < 33; y++) set(sx, y, C.white)
  set(13, 33, C.white)
  set(19, 33, C.white)

  // ---------- head ----------
  fill(ellipse(16, 19, 10.5, 9.2), C.fur, C.furShade, C.furLight)
  fill(ellipse(16, 23.2, 4.8, 3.2), C.muzzle, C.furLight)

  // ---------- cheeks ----------
  const blush = r === 'shy' || r === 'love' ? C.blushStrong : C.blush
  for (const [x, y] of [
    [9, 22],
    [10, 22],
    [22, 22],
    [23, 22],
  ])
    set(x, y, blush)
  if (r === 'shy' || r === 'love')
    for (const [x, y] of [
      [9, 23],
      [10, 23],
      [22, 23],
      [23, 23],
    ])
      set(x, y, blush)

  // ---------- eyes ----------
  const eyes: [number, number][] = [
    [12, 18],
    [20, 18],
  ]
  const eyeOpen = (x: number, y: number, big = false) => {
    const w = big ? 3 : 2
    const h = big ? 4 : 3
    for (let i = 0; i < w; i++)
      for (let j = 0; j < h; j++) set(x + i - (big ? 1 : 0), y + j - (big ? 1 : 0), C.eye)
    set(x - (big ? 1 : 0), y - (big ? 1 : 0), C.white)
  }
  const closed = f.blink || r === 'sleepy'
  for (const [ex, ey] of eyes) {
    if (r === 'shy') continue // paws cover the eyes
    if (closed) {
      set(ex - 1, ey + 1, C.eye)
      set(ex, ey + 2, C.eye)
      set(ex + 1, ey + 2, C.eye)
      set(ex + 2, ey + 1, C.eye)
    } else if (r === 'happy' || r === 'celebrate' || r === 'love') {
      set(ex - 1, ey + 2, C.eye)
      set(ex, ey + 1, C.eye)
      set(ex + 1, ey + 1, C.eye)
      set(ex + 2, ey + 2, C.eye)
    } else if (r === 'surprised') {
      eyeOpen(ex, ey, true)
    } else if (r === 'thinking') {
      // looking up and to the side
      set(ex, ey, C.eye)
      set(ex + 1, ey, C.eye)
      set(ex + 1, ey - 1, C.white)
      set(ex, ey + 1, C.eye)
      set(ex + 1, ey + 1, C.eye)
    } else if (r === 'sad') {
      set(ex, ey + 1, C.eye)
      set(ex + 1, ey + 1, C.eye)
      set(ex, ey + 2, C.eye)
      set(ex + 1, ey + 2, C.eye)
      set(ex - 1, ey + 1, C.eye)
      set(ex + 2, ey + 1, C.eye)
    } else {
      eyeOpen(ex, ey)
    }
  }
  // brows when worried / sad: the inner ends go up
  if (r === 'worried' || r === 'sad') {
    set(10, 16, C.brow)
    set(11, 16, C.brow)
    set(12, 15, C.brow)
    set(22, 16, C.brow)
    set(21, 16, C.brow)
    set(20, 15, C.brow)
  }

  // ---------- nose & mouth ----------
  set(15, 21, C.nose)
  set(16, 21, C.nose)
  const m = (pts: [number, number][], c = C.mouth) => pts.forEach(([x, y]) => set(x, y, c))
  if (r === 'celebrate' || r === 'happy' || r === 'love' || r === 'wave') {
    m([
      [14, 23],
      [15, 24],
      [16, 24],
      [17, 23],
      [15, 23],
      [16, 23],
    ])
    m(
      [
        [15, 24],
        [16, 24],
      ],
      C.tongue,
    )
    m([[15, 25]])
    m([[16, 25]])
  } else if (r === 'surprised') {
    m([
      [15, 23],
      [16, 23],
      [15, 24],
      [16, 24],
    ])
  } else if (r === 'sad' || r === 'worried') {
    m([
      [14, 24],
      [15, 23],
      [16, 23],
      [17, 24],
    ])
  } else if (r === 'thinking' || r === 'sleepy') {
    m([
      [15, 23],
      [16, 23],
    ])
  } else {
    // the little "ω" rabbit mouth under the nose
    m([
      [13, 22],
      [14, 23],
      [15, 22],
      [16, 22],
      [17, 23],
      [18, 22],
    ])
  }

  // ---------- paws ----------
  const paw = (x: number, y: number) => fill(ellipse(x, y, 2.4, 2.1), C.fur, C.furShade, C.furLight)
  if (r === 'shy') {
    paw(12.5, 19.5)
    paw(20.5, 19.5)
  } else if (r === 'thinking') {
    paw(19.5, 26.5)
  } else if (r === 'wave') {
    const up = f.step % 2 === 0
    paw(up ? 27 : 28, up ? 15 : 17)
  } else if (r === 'explain') {
    paw(27.5, 22)
  } else if (r === 'celebrate') {
    paw(5, f.step % 2 ? 15 : 17)
    paw(27, f.step % 2 ? 17 : 15)
  }

  // ---------- tears / sweat ----------
  if (r === 'sad') {
    const ty = 21 + (f.step % 3)
    set(11, ty, C.tear)
    set(11, ty + 1, C.tear)
  }
  if (r === 'worried') {
    set(26, 12, C.tear)
    set(26, 13, C.tear)
    set(25, 13, C.tear)
  }

  // ---------- outline around everything drawn so far ----------
  const out: Cell[] = g.slice()
  for (let y = 0; y < GRID; y++)
    for (let x = 0; x < GRID; x++) {
      if (g[y * GRID + x]) continue
      const n =
        (x > 0 && g[y * GRID + x - 1]) ||
        (x < GRID - 1 && g[y * GRID + x + 1]) ||
        (y > 0 && g[(y - 1) * GRID + x]) ||
        (y < GRID - 1 && g[(y + 1) * GRID + x])
      if (n) out[y * GRID + x] = C.outline
    }

  // ---------- floating marks (no outline) ----------
  const mark = (map: string[], x0: number, y0: number, color: string) =>
    map.forEach((row, j) => {
      for (let i = 0; i < row.length; i++) {
        if (row[i] === '.') continue
        const X = x0 + i
        const Y = y0 + j
        if (X >= 0 && Y >= 0 && X < GRID && Y < GRID) out[Y * GRID + X] = color
      }
    })
  const bob = f.step % 2
  if (r === 'surprised') mark(['#', '#', '#', '.', '#'], 33, 3, C.yellow)
  if (r === 'thinking') mark(['#.#.#'], 31, 5 - bob, C.grey)
  if (r === 'sleepy') mark(['###', '..#', '.#.', '###'], 32, 3 - bob, '#a5b4fc')
  if (r === 'love' || r === 'happy')
    mark(['.#.#.', '#####', '.###.', '..#..'], 32, 3 - bob, C.heart)
  if (r === 'explain') mark(['.#.', '###', '.#.'], 34, 9 - bob, C.yellow)
  if (r === 'celebrate') {
    const conf: [number, number, string][] = [
      [3, 2, C.yellow],
      [8, 1, C.heart],
      [30, 2, '#34d399'],
      [35, 6, C.yellow],
      [1, 8, '#60a5fa'],
      [37, 12, C.heart],
    ]
    for (const [x, y, c] of conf) {
      const Y = (y + f.step * 2) % 14
      out[Y * GRID + x] = c
    }
  }
  return out
}
