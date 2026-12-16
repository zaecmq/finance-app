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
  x: number
  y: number
  /** size of one pixel */
  px: number
  flip?: boolean
  /** hoodie colour (the accent), #rrggbb */
  hoodie: string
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
  const rows = [
    ...EARS[o.skin],
    ...(o.eyesClosed ? HEAD_CLOSED : HEAD),
    ...BODY,
    ...LEGS[o.frame % 2],
  ]
  for (let j = 0; j < rows.length; j++) {
    const r = rows[j]
    for (let i = 0; i < COLS; i++) {
      const c = r[i]
      if (!c || c === '.') continue
      ctx.fillStyle = pal[c] ?? '#ff00ff'
      const xi = o.flip ? COLS - 1 - i : i
      ctx.fillRect(Math.round(o.x + xi * o.px), Math.round(o.y + j * o.px), o.px, o.px)
    }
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
