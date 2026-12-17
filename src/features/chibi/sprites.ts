/**
 * Pixel-art chibi in a hoodie (style C chosen 16.12). One body for every skin; only the
 * ears and the colours differ. The hoodie takes the app's accent colour.
 *
 * Letters: o outline · b fur · p inner ear · e eye · n nose · w hoodie string · L legs ·
 *          h hoodie · H hood (darker) · r blush
 */
export type SkinId = 'hare' | 'cat' | 'fox' | 'penguin'
export const SKINS: SkinId[] = ['hare', 'cat', 'fox', 'penguin']

const EARS: Record<SkinId, string[]> = {
  hare: ['....oo..oo......', '...obbo.obbo....', '...obpo.obpo....', '...obpo.obpo....'],
  cat: ['................', '..o.......o.....', '.obo.....obo....', '.obpo...opbo....'],
  fox: ['.o.........o....', '.oo.......oo....', '.obo.....obo....', '.obpo...opbo....'],
  penguin: ['................', '................', '................', '................'],
}

const HEAD = [
  '..oHHHooHHHo....',
  '.oHbbbbbbbbHo...',
  '.oHbebbbbebHo...',
  '.oHbebbbbebHo...',
  '.oHbbbnnbbbHo...',
  '..oHbbbbbbHo....',
]
const HEAD_CLOSED = [
  '..oHHHooHHHo....',
  '.oHbbbbbbbbHo...',
  '.oHbbbbbbbbHo...',
  '.oHreebbeerHo...',
  '.oHbbbnnbbbHo...',
  '..oHbbbbbbHo....',
]
/** penguin: no fur on top, the hood sits on a dark head */
const BODY = ['..ohhhhhhhho....', '.ohhhhwwhhhho...', '.ohhhhwwhhhho...', '..ohhhhhhhho....']
const LEGS = [
  ['..oLLo..oLLo....', '..ooo....ooo....'],
  ['...oLLooLLo.....', '...ooo..ooo.....'],
]

export const COLS = 16
export const ROWS = EARS.hare.length + HEAD.length + BODY.length + 2

const FUR: Record<SkinId, Record<string, string>> = {
  hare: { b: '#c4b5fd', p: '#f9a8d4', L: '#c4b5fd', n: '#f472b6' },
  cat: { b: '#fbbf77', p: '#f9a8d4', L: '#fbbf77', n: '#f472b6' },
  fox: { b: '#fb923c', p: '#3b2a24', L: '#3b2a24', n: '#1e1b2e' },
  penguin: { b: '#f8fafc', p: '#f8fafc', L: '#f59e0b', n: '#f59e0b' },
}

export function mix(hex: string, to: string, t: number): string {
  const p = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16))
  const a = p(hex)
  const b = p(to)
  return `#${a
    .map((v, i) =>
      Math.round(v + (b[i] - v) * t)
        .toString(16)
        .padStart(2, '0'),
    )
    .join('')}`
}

export interface DrawOpts {
  skin: SkinId
  /** walking frame 0 / 1 */
  frame: number
  eyesClosed?: boolean
  /** swirly eyes after being spun round */
  dizzy?: boolean
  /** the face turned sideways (−2…2 cells) — for the spinning head */
  look?: number
  /** seen from behind (no face) */
  back?: boolean
  /** landing: crouched one row lower */
  squash?: boolean
  /** arms raised up to this height (local px above the sprite's top can be negative) */
  armsTo?: number
  x: number
  y: number
  /** size of one pixel */
  px: number
  flip?: boolean
  /** hoodie colour (the accent), #rrggbb */
  hoodie: string
}

const FACE = new Set(['e', 'n', 'r'])
const HEAD_DIZZY = [
  '..oHHHooHHHo....',
  '.oHbbbbbbbbHo...',
  '.oHbeebbeebHo...',
  '.oHbebbbbebHo...',
  '.oHbbbnnbbbHo...',
  '..oHbbbbbbHo....',
]
const CROUCH = ['..oLLLLLLLLo....']

/** move (or hide) the face inside the head rows — the head turning round */
function turnHead(rows: string[], look: number, back: boolean): string[] {
  return rows.map((r) => {
    const chars = [...r]
    const face: [number, string][] = []
    chars.forEach((c, i) => {
      if (FACE.has(c)) {
        face.push([i, c])
        chars[i] = 'b'
      }
    })
    if (!back)
      for (const [i, c] of face) {
        const j = i + look
        if (chars[j] === 'b') chars[j] = c
      }
    return chars.join('')
  })
}

export function drawChibi(ctx: CanvasRenderingContext2D, o: DrawOpts) {
  const fur = FUR[o.skin]
  const pal: Record<string, string> = {
    o: '#2a1f4a',
    e: '#1e1b2e',
    w: '#f4efff',
    r: '#f472b6',
    h: o.hoodie,
    H: mix(o.hoodie, '#000000', 0.28),
    ...fur,
  }
  if (o.skin === 'penguin') pal.H = '#1f2937'
  let head = o.eyesClosed ? HEAD_CLOSED : o.dizzy ? HEAD_DIZZY : HEAD
  if (o.look || o.back) head = turnHead(head, o.look ?? 0, !!o.back)
  const rows = o.squash
    ? [...EARS[o.skin], ...head, ...BODY.slice(0, 3), ...CROUCH, '................']
    : [...EARS[o.skin], ...head, ...BODY, ...LEGS[o.frame % 2]]
  const yOff = o.squash ? o.px : 0
  const cell = (i: number, j: number, c: string) => {
    ctx.fillStyle = c
    const xi = o.flip ? COLS - 1 - i : i
    ctx.fillRect(Math.round(o.x + xi * o.px), Math.round(o.y + yOff + j * o.px), o.px, o.px)
  }
  // arms up (hanging on / climbing over a ledge): drawn behind the body
  if (o.armsTo !== undefined) {
    const shoulder = EARS.hare.length + HEAD.length // row of the shoulders
    const top = Math.round(o.armsTo / o.px)
    for (const col of [0, 13]) {
      for (let j = top; j <= shoulder; j++) cell(col, j, j === top ? pal.b : pal.h)
      cell(col + (col === 0 ? -1 : 1), top, pal.o)
      cell(col, top - 1, pal.o)
    }
  }
  for (let j = 0; j < rows.length; j++) {
    const r = rows[j]
    for (let i = 0; i < COLS; i++) {
      const c = r[i]
      if (!c || c === '.') continue
      cell(i, j, pal[c] ?? '#ff00ff')
    }
  }
}

/** little stars going round the head when dizzy */
export function drawStars(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  t: number,
  k: number,
) {
  ctx.fillStyle = '#facc15'
  for (let i = 0; i < 3; i++) {
    const a = t / 8 + (i * Math.PI * 2) / 3
    const x = cx + Math.cos(a) * k * 6
    const y = cy + Math.sin(a) * k * 2
    ctx.fillRect(Math.round(x), Math.round(y), k, k)
    ctx.fillRect(Math.round(x - k), Math.round(y), k * 3, k / 2 > 1 ? k / 2 : 1)
  }
}

/** a puff of dust on landing */
export function drawDust(
  ctx: CanvasRenderingContext2D,
  cx: number,
  y: number,
  t: number,
  k: number,
) {
  ctx.fillStyle = '#a1a1aa99'
  const spread = t * 1.2
  for (const s of [-1, 1]) {
    ctx.fillRect(Math.round(cx + s * (8 + spread) * 1), Math.round(y - k - t / 3), k, k)
    ctx.fillRect(Math.round(cx + s * (14 + spread * 1.5)), Math.round(y - t / 2), k, k)
  }
}

/** small pixel icons above the head */
const ICONS: Record<string, { map: string[]; color: string }> = {
  heart: {
    map: ['.rr.rr.', 'rrrrrrr', 'rrrrrrr', '.rrrrr.', '..rrr..', '...r...'],
    color: '#f472b6',
  },
  bang: { map: ['yy', 'yy', 'yy', 'yy', '..', 'yy'], color: '#facc15' },
  drop: { map: ['.d.', 'ddd', 'ddd', '.d.'], color: '#60a5fa' },
  dots: { map: ['d.d.d'], color: '#a1a1aa' },
  z: { map: ['zzz', '..z', '.z.', 'z..', 'zzz'], color: '#a5b4fc' },
  note: { map: ['..nn', '..n.', '..n.', 'nnn.', 'nn..'], color: '#c4b5fd' },
}
export type IconId = keyof typeof ICONS

export function drawIcon(
  ctx: CanvasRenderingContext2D,
  id: IconId,
  x: number,
  y: number,
  k: number,
) {
  const ic = ICONS[id]
  ctx.fillStyle = ic.color
  ic.map.forEach((row, j) => {
    for (let i = 0; i < row.length; i++)
      if (row[i] !== '.') ctx.fillRect(x + i * k, y + j * k, k, k)
  })
}
