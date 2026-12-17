/**
 * Pixel-art chibi drawn after the user's own sketch (17.12): a front-facing little animal
 * in a shirt with a white patch. One body for every skin; ears, colours and a few face
 * details differ. The shirt takes the app's accent colour.
 *
 * Letters: K outline · L fur · M fur shade · d fur dark · P / p inner ear · B ear tip ·
 *          E eye · N nose · W muzzle · r blush · H shirt · h shirt shade · S patch ·
 *          A / a paws · F / f feet
 */
export type SkinId = 'hare' | 'cat' | 'fox' | 'penguin'
export const SKINS: SkinId[] = ['hare', 'cat', 'fox', 'penguin']

export const COLS = 18
export const ROWS = 28
/** first row of the head (under the ears) and of the shoulders */
export const HEAD_TOP = 8
export const SHOULDER_ROW = 19

const EARS: Record<SkinId, string[]> = {
  hare: [
    '...KKK......KKK...',
    '..KLLLK....KLLLK..',
    '..KMMMK....KMMMK..',
    '..KpPMK....KMPpK..',
    '..KpPMK....KMPpK..',
    '..KpPMK....KMPpK..',
    '..KpPMK....KMPpK..',
    '..KdMMKKKKKKMMdK..',
  ],
  cat: [
    '..................',
    '..................',
    '..................',
    '..................',
    '..K............K..',
    '..KLK........KLK..',
    '..KpLK......KLpK..',
    '..KdpLKKKKKKLpdK..',
  ],
  fox: [
    '..................',
    '..................',
    '..................',
    '..K............K..',
    '..KBK........KBK..',
    '..KBLK......KLBK..',
    '..KLpLK....KLpLK..',
    '..KdpLLKKKKLLpdK..',
  ],
  penguin: [
    '..................',
    '..................',
    '..................',
    '..................',
    '..................',
    '..................',
    '..................',
    '..KKKKKKKKKKKKKK..',
  ],
}

const HEAD = [
  '.KdMLLLLLLLLLLMdK.',
  '.KMLLLLLLLLLLLLMK.',
  'KMLLLLLLLLLLLLLLMK',
  'KMLLLELLLLLLELLLMK',
  'KMLLLELLLLLLELLLMK',
  'KMLLLELLLLLLELLLMK',
  'KMLLLLLLNNLLLLLLMK',
  'KdMLLLLLLLLLLLLMdK',
  '.KKMLLLLLLLLLLMKK.',
  '...KMLLLLLLLLMK...',
]
const BODY = [
  '..KHhhhhhhhhhhHK..',
  '.KHHHHHHHHHHHHHHK.',
  'KHHHhHHSSSSHHhHHHK',
  'KAHKHHHSSSSHHHKHAK',
  'KAaKHHHSSSSHHHKaAK',
  '.KKhHHHHHHHHHHhKK.',
  '..KhhhhhhhhhhhhK..',
]
/** walking: 0 left foot up · 1 standing · 2 right foot up · 3 standing */
const LEGS = [
  ['..KFFfKKKKKKfffK..', '...KKK.....KfFFK..', '............KKK...'],
  ['..KfffKKKKKKfffK..', '..KFFfK....KfFFK..', '...KKK......KKK...'],
  ['..KfffKKKKKKfFFK..', '..KFFfK.....KKK...', '...KKK............'],
]
const CROUCH = ['..KFFfKKKKKKfFFK..', '...KKK......KKK...']

const FUR: Record<SkinId, Record<string, string>> = {
  hare: { L: '#b1aaf3', M: '#9995e6', d: '#7257c4', P: '#fe73ab', p: '#fe95c2', N: '#fd579a' },
  cat: { L: '#fbc78a', M: '#f0a35a', d: '#d27f2e', P: '#fe73ab', p: '#fe95c2', N: '#fd579a' },
  fox: {
    L: '#fb923c',
    M: '#ea7a24',
    d: '#c2410c',
    P: '#fde2cc',
    p: '#fde2cc',
    B: '#3b2a24',
    N: '#211d35',
    W: '#fff4ea',
  },
  penguin: {
    L: '#f8fafc',
    M: '#334155',
    d: '#1e293b',
    N: '#f59e0b',
    A: '#334155',
    a: '#1e293b',
    F: '#f59e0b',
    f: '#d97706',
  },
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
  /** walking frame 0…3 (1 and 3 = both feet down) */
  frame: number
  eyesClosed?: boolean
  /** cross eyes after being spun round */
  dizzy?: boolean
  /** the face moved sideways (−2…2 cells): looking where it walks, the head spinning */
  look?: number
  /** seen from behind (no face, no patch) */
  back?: boolean
  /** landing: crouched, one row lower */
  squash?: boolean
  /** arms raised up to this height (local px above the sprite's top can be negative) */
  armsTo?: number
  x: number
  y: number
  /** size of one pixel */
  px: number
  flip?: boolean
  /** shirt colour (the accent), #rrggbb */
  hoodie: string
}

/** skin details painted over the shared head */
function skinHead(skin: SkinId, rows: string[][]) {
  if (skin === 'penguin') {
    // dark cap over the top of the head, white face below
    for (const j of [0, 1]) rows[j] = rows[j].map((c) => (c === 'L' ? 'M' : c))
    for (let i = 0; i < COLS; i++) if (i <= 3 || i >= 14) if (rows[2][i] === 'L') rows[2][i] = 'M'
  } else if (skin === 'fox') {
    // white cheeks
    for (const [j, a, b] of [
      [6, 2, 4],
      [7, 2, 5],
      [8, 3, 6],
      [6, 13, 15],
      [7, 12, 15],
      [8, 11, 14],
    ])
      for (let i = a; i <= b; i++) if (rows[j][i] === 'L') rows[j][i] = 'W'
  } else if (skin === 'cat') {
    // stripes on the forehead
    for (const [j, i] of [
      [0, 8],
      [0, 9],
      [1, 7],
      [1, 10],
    ])
      rows[j][i] = 'M'
  }
}

const EYE_L = 5
const EYE_R = 12
const FACE = new Set(['E', 'N', 'r'])

/** the head rows with eyes as asked, then moved (or hidden) for the head turning round */
function face(o: DrawOpts): string[] {
  const rows = HEAD.map((r) => [...r])
  skinHead(o.skin, rows)
  const fur = (j: number, i: number) => (rows[j][i] === 'E' ? 'L' : rows[j][i])
  if (o.dizzy) {
    // little crosses
    for (const c of [EYE_L, EYE_R]) {
      for (const j of [3, 4, 5]) rows[j][c] = fur(j, c)
      for (const [dj, di] of [
        [3, -1],
        [3, 1],
        [4, 0],
        [5, -1],
        [5, 1],
      ])
        rows[dj][c + di] = 'E'
    }
  } else if (o.eyesClosed) {
    // a short line, and a blush
    for (const c of [EYE_L, EYE_R]) for (const j of [3, 4]) rows[j][c] = fur(j, c)
    rows[5][EYE_L - 1] = 'E'
    rows[5][EYE_R + 1] = 'E'
    for (const i of [3, 4, 13, 14]) if (rows[6][i] === 'L' || rows[6][i] === 'W') rows[6][i] = 'r'
  }
  const look = o.look ?? 0
  if (o.back)
    // the back of the head: plain fur (a penguin is dark all over)
    return rows.map((r) =>
      r
        .map((c) => (c === 'W' || FACE.has(c) ? 'L' : c))
        .map((c) => (o.skin === 'penguin' && c === 'L' ? 'M' : c))
        .join(''),
    )
  if (!look) return rows.map((r) => r.join(''))
  return rows.map((r) => {
    const found: [number, string][] = []
    r.forEach((c, i) => {
      if (FACE.has(c)) {
        found.push([i, c])
        r[i] = 'L'
      }
    })
    for (const [i, c] of found) {
      const j = i + look
      if (r[j] === 'L' || r[j] === 'W') r[j] = c
    }
    return r.join('')
  })
}

export function drawChibi(ctx: CanvasRenderingContext2D, o: DrawOpts) {
  const pal: Record<string, string> = {
    K: '#2e234d',
    E: '#211d35',
    r: '#fe95c2',
    S: '#f3f1fd',
    H: o.hoodie,
    h: mix(o.hoodie, '#000000', 0.14),
    ...FUR.hare,
    ...FUR[o.skin],
  }
  pal.A = FUR[o.skin].A ?? pal.L
  pal.a = FUR[o.skin].a ?? pal.M
  pal.F = FUR[o.skin].F ?? pal.L
  pal.f = FUR[o.skin].f ?? pal.M

  let body = BODY
  if (o.back) body = body.map((r) => r.replace(/S/g, 'H'))
  // arms up: the paws at the sides become sleeves going up
  if (o.armsTo !== undefined) body = body.map((r) => r.replace(/[Aa]/g, 'H'))
  const legs = o.squash ? CROUCH : LEGS[[0, 1, 2, 1][((o.frame % 4) + 4) % 4]]
  const rows = [...EARS[o.skin], ...face(o), ...body, ...legs]
  // a crouch is shorter: keep the feet on the ground
  const yOff = (ROWS - rows.length) * o.px

  const cell = (i: number, j: number, c: string) => {
    ctx.fillStyle = c
    const xi = o.flip ? COLS - 1 - i : i
    ctx.fillRect(Math.round(o.x + xi * o.px), Math.round(o.y + yOff + j * o.px), o.px, o.px)
  }
  // arms up (hanging on / climbing over a ledge): drawn behind the body
  if (o.armsTo !== undefined) {
    const top = Math.min(SHOULDER_ROW, Math.round(o.armsTo / o.px))
    for (const [col, out, inner] of [
      [1, 0, 2],
      [16, 17, 15],
    ]) {
      cell(col, top - 1, pal.K)
      for (let j = top; j <= SHOULDER_ROW + 1; j++) {
        cell(col, j, j < top + 2 ? pal.A : pal.H)
        cell(out, j, pal.K)
        if (j < SHOULDER_ROW) cell(inner, j, pal.K)
      }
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
    const x = cx + Math.cos(a) * k * 8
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
