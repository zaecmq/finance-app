/**
 * Pixel-art chibi drawn after the user's second sketch (17.12): a round-headed animal with
 * angled ears, shiny eyes, a white muzzle with a little ω smile, blush, and a hoodie with
 * drawstrings. One body for every skin; the ears, colours and a few details differ.
 * The hoodie takes the app's accent colour.
 *
 * Letters: K outline · L fur · l fur light · M fur shade · P / q inner ear · B ear tip ·
 *          E eye / mouth · W muzzle, eye glint, drawstrings · N nose · r blush ·
 *          H hoodie · h hoodie shade · F / f feet
 */
export type SkinId = 'hare' | 'cat' | 'fox' | 'penguin'
export const SKINS: SkinId[] = ['hare', 'cat', 'fox', 'penguin']

const BASE = [
  '.....KKK.............KKK....',
  '....KllLK...........KlllK...',
  '...KllLLLK.........KllLLLK..',
  '...KlLLLLLK.......KlLLLLLK..',
  '...KlLPqLLK......KlLLqPLLK..',
  '...KlLPPqLK......KlLqPPLLK..',
  '...KlLPPqLLK....KlLLqPPLLK..',
  '...KLLPPPqLK....KLLqPPPLK...',
  '....KLPPPqLK....KLLqPPLLK...',
  '....KLLPPqLM....KLqPPPLK....',
  '.....KLPqqLMKKKKMLqqPLLK....',
  '.....KLLqqlllllLLLqqLLK.....',
  '......KLllllLLLLLLLLMK......',
  '......KllllLLLLLLLLLLK......',
  '.....KlllLLLLLLLLLLLLLK.....',
  '....KlllLLLLLLLLLLLLLLLK....',
  '....KlLLLLLLLLLLLLLLLLLK....',
  '...KlLLLLLLLLLLLLLLLLLLLK...',
  '...KLLLLLLLLLLLLLLLLLLLLK...',
  '...KLLLLEELLLLLLLLEELLLLK...',
  '..KLLLLEWELLLLLLLLEWELLLMK..',
  '.KlLLLLEEELLLLLLLLEEELLLMMK.',
  '.KLLLLLLEEWWWWWWWWEELLLLLMK.',
  '.KLLLrrrLWWWWNNWWWWLrrrLLMK.',
  '.KLLLrrrLWWEWEEWEWWLrrrLMMK.',
  '.KMMLLLLLWWWEWWEWWWLLLLLMMK.',
  '..KMMLLLLLWWWWWWWWLLLLLMMK..',
  '...KMMMLLLLWWWWWWLLLLMMMK...',
  '....KKMMMLLLLLLLLLLMMMKK....',
  '....KhKKKKMMMMMMMMKKKKhK....',
  '....KhHHHHKKMMMMKKHHHHhK....',
  '.....KKKHHHHKMHKHHHHKKK.....',
  '....KHHhKhWhHKKHhWhhhHHK....',
  '...KHHHHHHWHHHHHHWHHHHHHK...',
  '..KHHHKHHHWHHHHHHWHHHKHHHK..',
  '..KHHhKHHHWHHHHHHWHHHKhHHK..',
  '.KLKHhKHHHWHHHHHHWHHHKhHKLK.',
  '.KLLKKHHHHKHHHHHHKHHHHKhLLK.',
  '.KLLMKHHHHHHHHHHHHHHHHKMLLK.',
  '..KKKKhHHHHHHHHHHHHHHhKKKK..',
  '.....KhhHHHHHHHHHHHHhhK.....',
  '.....KhhhhHHHHHHHhhhhhK.....',
  '......KhhhhhhhhhhhhhhK......',
  '......KKMMMKKKKKKMMMKK......',
  '.......KLLMMK..KMMLLK.......',
  '......KLLLLMK..KMLLLLK......',
  '.......KKKKK....KKKKK.......',
]
export const COLS = 28
export const ROWS = BASE.length
/** first row of the head (under the ears) and of the shoulders */
export const HEAD_TOP = 12
export const SHOULDER_ROW = 32
/** the face: eyes, muzzle, blush */
const FACE_TOP = 19
const FACE_BOTTOM = 27
const LEGS_TOP = 43
const EYES = [7, 18]

/** small, rounded cat ears (from row 8) */
const CAT_EARS = [
  '.....KKK............KKK.....',
  '.....KlPK..........KPLK.....',
  '.....KLPqK........KqPLK.....',
  '.....KLqPLlllllLLLLPqLK.....',
]
/** tall, narrow fox ears with dark tips (from row 4) */
const FOX_EARS = [
  '.....K................K.....',
  '.....KK..............KK.....',
  '.....KBK............KBK.....',
  '.....KBBK..........KBBK.....',
  '.....KBLPK........KPLBK.....',
  '.....KLPqLK......KLqPLK.....',
  '.....KLPqPLK....KLPqPLK.....',
  '.....KLqPLllllllLLLPqLK.....',
]
/**
 * Tails, drawn outside the 28-column body. `side` is seen from the front: it sticks out
 * behind the character (to the left when facing right; the sprite is flipped when walking
 * left, so it always trails). `back` is seen from behind, over the hoodie. x / y are the
 * body's cells (x can go below 0).
 */
interface TailMap {
  x: number
  y: number
  map: string[]
}
const CAT_TAIL = [
  '...KKKK..........',
  '..KLLZLK.........',
  '.KLZKKLLK........',
  '.KLK..KZLK.......',
  '.KK...KLLK.......',
  '......KLLLK......',
  '......KZZZK......',
  '.......KLLLK.....',
  '.......KLLLK.....',
  '........KZZZK....',
  '........KLLLK....',
  '.........KLLLK...',
  '.........KZZZK...',
  '..........KLLLK..',
  '..........KLLLK..',
  '...........KZZZK.',
  '...........KLLLK.',
  '............KKK..',
]
const TAILS: Partial<Record<SkinId, { side: TailMap; back: TailMap }>> = {
  hare: {
    // a fluffy white pompom
    side: { x: -4, y: 36, map: ['.KKKK.', 'KWWWlK', 'KWWllK', 'KWlllK', '.KKKK.'] },
    back: {
      x: 10,
      y: 36,
      map: ['..KKKK..', '.KWWWlK.', 'KWWWWllK', 'KWWWlllK', '.KWlllK.', '..KKKK..'],
    },
  },
  cat: {
    // striped, rising from the hip and curling over at the tip
    side: { x: -9, y: 25, map: CAT_TAIL },
    back: { x: 10, y: 25, map: CAT_TAIL.map((r) => [...r].reverse().join('')) },
  },
  fox: {
    // big and bushy with a white tip
    side: {
      x: -6,
      y: 29,
      map: [
        '.KK.........',
        'KWWK........',
        'KWWWK.......',
        'KWWWLK......',
        '.KLLLLK.....',
        '.KLLLLLK....',
        '.KMLLLLLK...',
        '.KMLLLLLLK..',
        '..KMLLLLLLK.',
        '..KMMLLLLLLK',
        '...KMMLLLLLK',
        '....KMMMLLLK',
        '.....KKMMMK.',
        '.......KKK..',
      ],
    },
    back: {
      x: 9,
      y: 34,
      map: [
        '...KKKK...',
        '..KLLLLK..',
        '.KLLLLLLK.',
        '.KLLLLLMK.',
        'KLLLLLLMMK',
        'KLLLLLLMMK',
        'KLLLLLMMMK',
        '.KLLLMMMK.',
        '.KWWWWWWK.',
        '..KWWWWK..',
        '...KWWK...',
        '....KK....',
      ],
    },
  },
  penguin: {
    // a short dark wedge
    side: { x: -2, y: 39, map: ['...KK', '..KLK', '.KLLK', 'KLLLK', 'KKKKK'] },
    back: { x: 11, y: 40, map: ['KKKKKK', 'KLLLLK', '.KLLK.', '..KK..'] },
  },
}

/** the hood lying on the back, seen from behind */
const HOOD: TailMap = {
  x: 8,
  y: 31,
  map: ['KjjjjjjjjjjK', 'KhhHHHHHHhhK', '.KhhHHHHhhK.', '..KhhhhhhK..', '...KKKKKK...'],
}

const FUR: Record<SkinId, Record<string, string>> = {
  hare: { L: '#b2a6f4', l: '#d4ccf6', M: '#9284f0', P: '#f4a6c4', q: '#e4729c', N: '#e4729c' },
  // a grey tabby
  cat: {
    L: '#b9bdcb',
    l: '#dadde6',
    M: '#9198ab',
    Z: '#6a7086',
    w: '#4a4560',
    P: '#f4a6c4',
    q: '#e4729c',
    N: '#e4729c',
  },
  fox: {
    L: '#fb8a2e',
    l: '#fdb06a',
    M: '#de6a17',
    P: '#fde2cc',
    q: '#f6c39e',
    B: '#3b2a24',
    N: '#211d35',
    F: '#4a3329',
    f: '#33231c',
  },
  penguin: {
    L: '#3d4a66',
    l: '#56658a',
    M: '#2c3650',
    N: '#f59e0b',
    n: '#d97706',
    Y: '#fcd34d',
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
  /** walking frame 0…3 (0 left foot up · 2 right foot up · 1, 3 both down) */
  frame: number
  eyesClosed?: boolean
  /** cross eyes after being spun round */
  dizzy?: boolean
  /** the face moved sideways (−2…2 cells): looking where it walks, the head spinning */
  look?: number
  /** offended: frowning brows, narrowed eyes, a sad little mouth */
  angry?: boolean
  /** seen from behind (no face) */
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
  /** hoodie colour (the accent), #rrggbb */
  hoodie: string
}

type Grid = string[][]
const FUR_CELLS = new Set(['L', 'l', 'M'])

/** the skin's ears and face details on the shared body (built once per skin) */
function skinBase(skin: SkinId): Grid {
  const g = BASE.map((r) => [...r])
  // feet get their own letters (a penguin has orange feet, a fox dark ones)
  for (let j = LEGS_TOP; j < g.length; j++)
    g[j] = g[j].map((c) => (c === 'L' || c === 'l' ? 'F' : c === 'M' ? 'f' : c))
  const paint = (rows: string[], top: number, left: number, behind = false) =>
    rows.forEach((r, k) =>
      [...r].forEach((c, i) => {
        if (c !== '.' && (!behind || g[top + k][left + i] === '.')) g[top + k][left + i] = c
      }),
    )
  if (skin !== 'hare') {
    for (let j = 0; j < 12; j++) g[j] = [...'.'.repeat(COLS)]
    if (skin === 'cat') paint(CAT_EARS, 8, 0)
    else if (skin === 'fox') paint(FOX_EARS, 4, 0)
    else
      // a round head with a little tuft
      paint(
        [
          '.............KK.............',
          '............K..K............',
          '..........KKKKKKKK..........',
          '........KKLLLLLLLLKK........',
          '.......KLlllLLLLLLLLK.......',
        ],
        7,
        0,
      )
  }
  if (skin === 'cat') {
    // tabby stripes on the forehead and cheeks, whiskers, a thin striped tail
    for (const [j, i] of [
      [13, 11],
      [13, 13],
      [13, 14],
      [13, 16],
      [14, 12],
      [14, 15],
      [15, 13],
      [15, 14],
      [19, 4],
      [19, 23],
      [20, 3],
      [20, 24],
    ])
      g[j][i] = 'Z'
    for (const j of [23, 25]) for (const i of [0, 1, 2, 3, 24, 25, 26, 27]) g[j][i] = 'w'
  }
  if (skin === 'fox') {
    // a white chin and cheeks, dark paws, a bushy tail with a white tip
    for (let j = 25; j <= 28; j++)
      for (let i = 3; i <= 24; i++) if (FUR_CELLS.has(g[j][i])) g[j][i] = 'W'
    for (let j = 36; j <= 38; j++)
      for (const i of [1, 2, 3, 24, 25, 26])
        if (g[j][i] === 'L' || g[j][i] === 'l') g[j][i] = 'F'
        else if (g[j][i] === 'M') g[j][i] = 'f'
  }
  if (skin === 'penguin') {
    // a white heart-shaped face (two lobes round the eyes), an orange beak instead of
    // the smile, yellow patches at the sides of the head, dark flippers
    const inside = (i: number, j: number, cx: number, cy: number, rx: number, ry: number) =>
      ((i - cx) / rx) ** 2 + ((j - cy) / ry) ** 2 < 1
    for (let j = 15; j <= 28; j++)
      for (let i = 0; i < COLS; i++)
        if (
          (inside(i, j, 8, 21, 4.6, 5) ||
            inside(i, j, 19, 21, 4.6, 5) ||
            inside(i, j, 13.5, 24.5, 8, 4.2)) &&
          (FUR_CELLS.has(g[j][i]) || g[j][i] === 'E' || g[j][i] === 'W' || g[j][i] === 'r')
        )
          g[j][i] = g[j][i] === 'E' && j < 23 ? 'E' : g[j][i] === 'r' ? 'r' : 'W'
    for (const [j, a, b] of [
      [23, 12, 15],
      [24, 13, 14],
    ])
      for (let i = a; i <= b; i++) g[j][i] = j === 23 ? 'N' : 'n'
    for (const [j, i] of [
      [20, 2],
      [21, 2],
      [21, 3],
      [22, 2],
      [22, 3],
      [23, 2],
      [23, 3],
      [24, 3],
    ])
      for (const x of [i, COLS - 1 - i]) if (FUR_CELLS.has(g[j][x])) g[j][x] = 'Y'
  }
  return g
}
const SKIN_GRID = new Map<SkinId, Grid>()
function grid(skin: SkinId): Grid {
  let g = SKIN_GRID.get(skin)
  if (!g) {
    g = skinBase(skin)
    SKIN_GRID.set(skin, g)
  }
  return g.map((r) => [...r])
}

function setEyes(g: Grid, rows: string[]) {
  EYES.forEach((x0, k) => {
    for (let j = 0; j < 4; j++)
      for (let t = 0; t < 3; t++) {
        const fur = g[FACE_TOP][x0 + t] === 'W' ? 'W' : 'L'
        g[FACE_TOP + j][x0 + t] = fur
        // the left eye is drawn as given, the right one mirrored
        const c = rows[j][k ? 2 - t : t]
        if (c !== '.') g[FACE_TOP + j][x0 + t] = c
      }
  })
}

function sprite(o: DrawOpts): Grid {
  const g = grid(o.skin)
  const isFace = (j: number, i: number) =>
    j >= FACE_TOP && j <= FACE_BOTTOM && ['E', 'W', 'N', 'n', 'r'].includes(g[j][i])
  if (o.dizzy) setEyes(g, ['E.E', '.E.', 'E.E', '...'])
  else if (o.angry) {
    setEyes(g, ['...', 'EEE', 'EEE', '.EE'])
    // brows sloping down towards the middle
    for (const [j, i] of [
      [17, 6],
      [17, 7],
      [18, 8],
      [18, 9],
    ])
      for (const x of [i, COLS - 1 - i])
        if (FUR_CELLS.has(g[j][x]) || g[j][x] === 'W') g[j][x] = 'E'
    // the ω smile turns into a frown (a penguin keeps its beak)
    if (o.skin !== 'penguin') {
      for (const j of [24, 25]) for (let i = 10; i <= 17; i++) if (g[j][i] === 'E') g[j][i] = 'W'
      for (const [j, i] of [
        [25, 12],
        [24, 13],
        [24, 14],
        [25, 15],
      ])
        g[j][i] = 'E'
    }
  } else if (o.eyesClosed) setEyes(g, ['...', '...', 'EEE', '...'])

  if (o.back) {
    for (let j = HEAD_TOP; j <= FACE_BOTTOM + 1; j++)
      for (let i = 0; i < COLS; i++)
        if (['E', 'W', 'N', 'n', 'r', 'Y'].includes(g[j][i])) g[j][i] = 'L'
        // whiskers belong to the face: the plain outline is back
        else if (g[j][i] === 'w')
          g[j][i] = BASE[j][i] === 'K' ? 'K' : BASE[j][i] === '.' ? '.' : 'L'
    // the backs of the ears: fur, not the pink inside
    for (let j = 0; j < HEAD_TOP; j++)
      g[j] = g[j].map((c) => (c === 'P' ? 'l' : c === 'q' ? 'L' : c))
    // no drawstrings at the back
    for (let j = SHOULDER_ROW; j < LEGS_TOP; j++) g[j] = g[j].map((c) => (c === 'W' ? 'H' : c))
  } else if (o.look) {
    const moved: [number, number, string][] = []
    for (let j = FACE_TOP; j <= FACE_BOTTOM; j++)
      for (let i = 0; i < COLS; i++)
        if (isFace(j, i)) {
          moved.push([j, i + o.look, g[j][i]])
          g[j][i] = 'L'
        }
    for (const [j, i, c] of moved) if (FUR_CELLS.has(g[j][i] ?? '')) g[j][i] = c
  }

  // walking: one foot lifted
  const foot = [0, -1, 1, -1][((o.frame % 4) + 4) % 4]
  if (foot >= 0 && !o.squash) {
    const [a, b] = foot === 0 ? [0, 13] : [14, COLS - 1]
    const last = g.length - 1
    for (let j = LEGS_TOP; j <= last; j++)
      for (let i = a; i <= b; i++) {
        const below = j < last ? g[j + 1][i] : '.'
        // the hoodie's hem stays where it is
        if (below !== '.' || g[j][i] !== 'K' || j === last) g[j][i] = below
      }
  }
  if (o.squash) g.splice(LEGS_TOP, 1)

  // arms up: no paws at the sides (the raised arms are drawn separately)
  if (o.armsTo !== undefined)
    for (let j = 36; j <= 38; j++) {
      for (const i of [0, 1, 2, 25, 26, 27]) g[j][i] = '.'
      g[j][3] = 'K'
      g[j][24] = 'K'
    }
  return g
}

/** the colours of a skin, with the hoodie in the accent colour */
export function chibiPalette(skin: SkinId, hoodie: string): Record<string, string> {
  const fur = { ...FUR.hare, ...FUR[skin] }
  const pal: Record<string, string> = {
    K: '#2e2160',
    E: '#201432',
    W: '#f4f2fa',
    r: '#f6a8c6',
    H: hoodie,
    h: mix(hoodie, '#1a1030', 0.3),
    j: mix(hoodie, '#ffffff', 0.25),
    ...fur,
  }
  pal.F = fur.F ?? fur.L
  pal.f = fur.f ?? fur.M
  return pal
}

/** a fresh copy of a skin's whole sprite (letters), standing, facing front */
export const chibiGrid = (skin: SkinId): string[][] => grid(skin)

export function drawChibi(ctx: CanvasRenderingContext2D, o: DrawOpts) {
  const pal = chibiPalette(o.skin, o.hoodie)
  const rows = sprite(o)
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
    for (const [a, out, inner] of [
      [1, 0, 3],
      [25, 27, 24],
    ]) {
      for (const i of [a, a + 1]) cell(i, top - 1, pal.K)
      for (let j = top; j <= SHOULDER_ROW + 2; j++) {
        for (const i of [a, a + 1]) cell(i, j, j < top + 2 ? pal.F : pal.H)
        cell(out, j, pal.K)
        if (j < SHOULDER_ROW) cell(inner, j, pal.K)
      }
    }
  }
  // extra pieces outside the body grid; a crouch moves the lower body up a row
  const extra = (t: TailMap, mirror: boolean) =>
    t.map.forEach((row, k) =>
      [...row].forEach((c, n) => {
        if (c === '.') return
        const j = t.y + k - (o.squash && t.y + k >= LEGS_TOP ? 1 : 0)
        cell(mirror ? COLS - 1 - (t.x + n) : t.x + n, j, pal[c] ?? '#ff00ff')
      }),
    )
  const tail = TAILS[o.skin]
  // seen from the front the tail is behind the body
  if (tail && !o.back) extra(tail.side, false)
  for (let j = 0; j < rows.length; j++) {
    const r = rows[j]
    for (let i = 0; i < COLS; i++) {
      const c = r[i]
      if (!c || c === '.') continue
      cell(i, j, pal[c] ?? '#ff00ff')
    }
  }
  // seen from behind: the hood and the tail are on top
  if (o.back) {
    extra(HOOD, false)
    if (tail) extra(tail.back, false)
  }
}

/** how far a tail sticks out to the side of the body (cells), for canvases around it */
export const TAIL_MARGIN = 9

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
  // the 'cross vein' of an angry cartoon character
  anger: { map: ['aa.aa', 'a...a', '.....', 'a...a', 'aa.aa'], color: '#ef4444' },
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
