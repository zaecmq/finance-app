import type { Reaction } from './store'
import { chibiGrid, chibiPalette, mix, type SkinId } from '../chibi/sprites'

/**
 * The assistant (19.12: it is the chibi the user picked — hare, cat, fox or penguin):
 * the same pixel character as on Home, down to the waist, on a 44×44 grid with room at the
 * sides for its arms. Each reaction swaps the eyes, brows, mouth and blush, may raise an arm
 * from the shoulder (waving, pointing) or both paws to the eyes, and adds a floating icon.
 * Small sizes (icons in lists) show just the head and shoulders.
 */
export const GRID = 44
/** the body (28 wide) in the middle, its waist (sprite row 42) at the bottom */
const OX = 8
const WAIST = 42
/** the head-and-shoulders crop for small icons */
export const ICON_GRID = 32
/** left edge of the icons' corner (top right) */
const RX = GRID - 10

/** grid size of a frame: the full half-body or the small icon crop */
export const gridOf = (icon?: boolean) => (icon ? ICON_GRID : GRID)

export interface HareFrame {
  /** which character (default: the hare) */
  skin?: SkinId
  reaction: Reaction
  /** 0..n animation step (waving paw, floating icons) */
  step: number
  blink: boolean
  /** twitch one ear now and then */
  twitch: boolean
  /** hoodie colour (accent) */
  hoodie: string
  /** small: head and shoulders only, no arms */
  icon?: boolean
}

type Cell = string | null
type Grid = string[][]

// face places in the chibi's own cells
const EYE_X = [7, 18]
const EYE_Y = 19
const MOUTH_TOP = 24

/** 3×4 eye patterns for the left eye; the right one is mirrored */
const EYES: Record<string, string[]> = {
  normal: ['.EE', 'EWE', 'EEE', '.EE'],
  closed: ['...', '...', 'EEE', '...'],
  happy: ['...', '.E.', 'E.E', '...'],
  wide: ['EEE', 'EWE', 'EEE', 'EEE'],
  down: ['...', '...', 'EEE', '.EE'],
  up: ['EWE', 'EEE', '.E.', '...'],
  heart: ['v.v', 'vvv', '.v.', '...'],
}
/** mouths under the nose (rows 24…26, cols 10…17); '.' leaves the muzzle */
const MOUTHS: Record<string, string[]> = {
  smile: ['.E.EE.E.', '..E..E..', '........'],
  open: ['..EEEE..', '..EttE..', '...EE...'],
  flat: ['........', '..EEEE..', '........'],
  frown: ['...EE...', '..E..E..', '........'],
  o: ['...EE...', '...EE...', '........'],
  wobbly: ['..E.E.E.', '.E.E.E..', '........'],
}

interface Look {
  eyes: keyof typeof EYES
  mouth: keyof typeof MOUTHS
  /** brows: up in the middle (worried) or raised (surprised, thinking) */
  brows?: 'worried' | 'raised'
  blush?: 'strong'
  paws?: 'wave' | 'eyes' | 'point'
  icon?: 'heart' | 'z' | 'q' | 'bang' | 'drop' | 'tear' | 'stars' | 'bulb'
}
const LOOKS: Record<Reaction, Look> = {
  idle: { eyes: 'normal', mouth: 'smile' },
  wave: { eyes: 'happy', mouth: 'open', paws: 'wave' },
  happy: { eyes: 'happy', mouth: 'open', blush: 'strong' },
  celebrate: { eyes: 'happy', mouth: 'open', blush: 'strong', icon: 'stars' },
  thinking: { eyes: 'up', mouth: 'flat', brows: 'raised', icon: 'q' },
  explain: { eyes: 'normal', mouth: 'open', paws: 'point', icon: 'bulb' },
  worried: { eyes: 'normal', mouth: 'wobbly', brows: 'worried', icon: 'drop' },
  sad: { eyes: 'down', mouth: 'frown', brows: 'worried', icon: 'tear' },
  surprised: { eyes: 'wide', mouth: 'o', brows: 'raised', icon: 'bang' },
  shy: { eyes: 'closed', mouth: 'smile', blush: 'strong', paws: 'eyes' },
  sleepy: { eyes: 'closed', mouth: 'o', icon: 'z' },
  love: { eyes: 'heart', mouth: 'open', blush: 'strong', icon: 'heart' },
}

const EXTRA = {
  v: '#f43f7a', // heart eyes
  t: '#fb7185', // tongue
  R: '#f490b8', // strong blush
  b: '#60a5fa', // tear / sweat
  y: '#facc15', // stars, bulb, "!"
  g: '#c4b5fd', // "?" and "z"
  p: '#f472b6', // floating heart
}

const FUR = new Set(['L', 'l', 'M'])

function setEyes(g: Grid, pattern: string[], bg: string) {
  EYE_X.forEach((x0, k) => {
    for (let j = 0; j < 4; j++)
      for (let t = 0; t < 3; t++) {
        g[EYE_Y + j][x0 + t] = bg
        const c = pattern[j][k ? 2 - t : t]
        if (c !== '.') g[EYE_Y + j][x0 + t] = c
      }
  })
}

function setMouth(g: Grid, pattern: string[], top: number) {
  for (let j = 0; j < 3; j++)
    for (let i = 0; i < 8; i++) {
      const y = top + j
      const x = 10 + i
      if (g[y][x] === 'E') g[y][x] = 'W'
      if (pattern[j][i] !== '.' && g[y][x] === 'W') g[y][x] = pattern[j][i]
    }
}

/**
 * A penguin has no mouth, only its beak (rows 23–24 of the sprite): an open beak shows a
 * dark gap and the lower half drops a row; otherwise it stays closed.
 */
function penguinBeak(g: Grid, open: boolean) {
  if (!open) return
  for (let i = 12; i <= 15; i++) g[23][i] = 'N'
  g[24][12] = 'n'
  g[24][13] = 'E'
  g[24][14] = 'E'
  g[24][15] = 'n'
  g[25][13] = 'n'
  g[25][14] = 'n'
}

/** paint a small map at grid position (x, y) of the 40×40 frame */
function stamp(out: Cell[], pal: Record<string, string>, map: string[], x: number, y: number) {
  map.forEach((row, j) =>
    [...row].forEach((c, i) => {
      const X = x + i
      const Y = y + j
      if (c === '.' || X < 0 || Y < 0 || X >= GRID || Y >= GRID) return
      out[Y * GRID + X] = pal[c] ?? c
    }),
  )
}

/** a paw seen from the front, with pads; a fox's is dark, a penguin has a flipper */
const PAW = ['.KKKKK.', 'KLlLLLK', 'KLPLPLK', 'KLLPLLK', 'KMLLLMK', '.KKKKK.']
const PAWS: Partial<Record<SkinId, string[]>> = {
  fox: ['.KKKKK.', 'KFfFFFK', 'KFFFFFK', 'KFFFFFK', 'KfFFFfK', '.KKKKK.'],
  penguin: ['..KKK..', '.KLLLK.', '.KLlLK.', 'KLLlLLK', 'KLLLLLK', '.KKKKK.'],
}

/** the first row of a skin's sprite that has anything in it (the ears' tips) */
const TOPS = new Map<SkinId, number>()
function topRow(skin: SkinId): number {
  let t = TOPS.get(skin)
  if (t === undefined) {
    const g = chibiGrid(skin)
    t = Math.max(
      0,
      g.findIndex((r) => r.some((c) => c !== '.')),
    )
    TOPS.set(skin, t)
  }
  return t
}

const ICONS: Record<NonNullable<Look['icon']>, string[]> = {
  heart: ['.pp.pp.', 'ppppppp', 'ppppppp', '.ppppp.', '..ppp..', '...p...'],
  z: ['gggg', '..g.', '.g..', 'gggg'],
  q: ['.ggg.', 'g...g', '...g.', '..g..', '.....', '..g..'],
  bang: ['yy', 'yy', 'yy', 'yy', '..', 'yy'],
  drop: ['.b.', 'bbb', 'bbb', '.b.'],
  tear: ['b', 'b'],
  stars: ['.y.', 'yyy', '.y.'],
  bulb: ['.yyy.', 'yyyyy', 'yyyyy', '.yyy.', '.KKK.', '..K..'],
}

/** the arm hanging at the side is taken away when that arm is raised (sprite cells) */
function lowerArmOff(g: Grid, side: 0 | 1) {
  const X = (i: number) => (side ? 27 - i : i)
  for (let j = 33; j <= 39; j++) {
    for (const i of [0, 1, 2]) g[j][X(i)] = '.'
    g[j][X(3)] = 'K'
    if (j >= 34 && j <= 38) for (const i of [4, 5, 6]) g[j][X(i)] = 'H'
    if (j === 39) for (const i of [4, 5]) g[j][X(i)] = 'h'
  }
}

/**
 * A sleeve from the shoulder to the wrist (frame cells), drawn over the body: a thick line
 * with an outline, a darker underside and a light cuff at the wrist.
 */
function sleeve(
  out: Cell[],
  pal: Record<string, string>,
  from: [number, number],
  to: [number, number],
) {
  const R = 1.75
  const inside = new Set<number>()
  const steps = 24
  for (let k = 0; k <= steps; k++) {
    const cx = from[0] + ((to[0] - from[0]) * k) / steps
    const cy = from[1] + ((to[1] - from[1]) * k) / steps
    for (let y = Math.floor(cy - R); y <= Math.ceil(cy + R); y++)
      for (let x = Math.floor(cx - R); x <= Math.ceil(cx + R); x++)
        if ((x - cx) ** 2 + (y - cy) ** 2 <= R * R && x >= 0 && y >= 0 && x < GRID && y < GRID)
          inside.add(y * GRID + x)
  }
  const near = (i: number, d: number) => inside.has(i + d)
  for (const i of inside)
    for (const d of [-1, 1, -GRID, GRID])
      if (!inside.has(i + d) && i + d >= 0 && i + d < GRID * GRID) out[i + d] = pal.K
  for (const i of inside) {
    const x = i % GRID
    const y = Math.floor(i / GRID)
    const wrist = (x - to[0]) ** 2 + (y - to[1]) ** 2 <= 2.2
    out[i] = wrist ? pal.j : !near(i, GRID) || !near(i, 1) ? pal.h : pal.H
  }
}

export function renderHare(f: HareFrame): Cell[] {
  const look = LOOKS[f.reaction] ?? LOOKS.idle
  const skin = f.skin ?? 'hare'
  const penguin = skin === 'penguin'
  const g = chibiGrid(skin)
  const pal: Record<string, string> = { ...chibiPalette(skin, f.hoodie), ...EXTRA }
  pal.j = mix(f.hoodie, '#ffffff', 0.25)
  const size = gridOf(f.icon)
  const top = topRow(skin)
  // sprite row → frame row: the waist at the bottom (icon: the ears' tips at the top)
  const dy = f.icon ? 1 - top : GRID - 1 - WAIST
  const ox = f.icon ? 2 : OX
  const arms = !f.icon && look.paws

  // face (a penguin's is white, its mouth sits under the beak)
  const eyes = f.blink && look.eyes !== 'closed' && look.eyes !== 'heart' ? 'closed' : look.eyes
  setEyes(g, EYES[eyes], penguin ? 'W' : 'L')
  if (penguin) penguinBeak(g, look.mouth === 'open' || look.mouth === 'o')
  else setMouth(g, MOUTHS[look.mouth], MOUTH_TOP)
  if (look.brows) {
    const cells =
      look.brows === 'worried'
        ? [
            [17, 8],
            [17, 9],
            [18, 6],
            [18, 7],
          ]
        : [
            [17, 7],
            [17, 8],
            [17, 9],
          ]
    for (const [j, i] of cells)
      for (const x of [i, 27 - i]) if (FUR.has(g[j][x]) || g[j][x] === 'W') g[j][x] = 'E'
  }
  if (look.blush === 'strong')
    for (const j of [23, 24])
      for (let i = 4; i <= 8; i++)
        for (const x of [i, 27 - i]) if (g[j][x] === 'r' || FUR.has(g[j][x])) g[j][x] = 'R'

  // an ear twitch: the tip of the hare's right ear leans out one cell
  if (f.twitch && skin === 'hare')
    for (let j = 0; j < 3; j++) {
      g[j].splice(27, 1)
      g[j].splice(17, 0, '.')
    }

  // a raised arm leaves the side where it hung
  if (arms === 'eyes') {
    lowerArmOff(g, 0)
    lowerArmOff(g, 1)
  } else if (arms) lowerArmOff(g, 0)

  const out: Cell[] = new Array(size * size).fill(null)
  for (let j = 0; j < g.length; j++) {
    const y = j + dy
    if (y < 0 || y >= size) continue
    for (let i = 0; i < 28; i++) {
      const c = g[j][i]
      const x = i + ox
      if (c && c !== '.' && x >= 0 && x < size) out[y * size + x] = pal[c] ?? null
    }
  }
  if (f.icon) return out

  // arms: sprite cells → frame cells
  const P = (i: number, j: number): [number, number] => [i + OX, j + dy]
  const paw = PAWS[skin] ?? PAW
  const s = f.step
  if (arms === 'eyes') {
    // both paws up to the eyes, the arms crossing the chest from the shoulders
    for (const side of [0, 1] as const) {
      const ex = side ? EYE_X[1] + 1 : EYE_X[0] + 1
      const sh = side ? 24 : 3
      sleeve(out, pal, P(sh, 35), P(ex + (side ? -1 : 1), EYE_Y + 6))
      stamp(out, pal, paw, ...P(ex - 3, EYE_Y - 1))
    }
  } else if (arms === 'wave' || arms === 'point') {
    // the left arm raised from the shoulder; waving rocks the paw from side to side
    const wave = arms === 'wave'
    const dx = wave ? [-1, 0, 1, 0][s % 4] : 1
    const wrist: [number, number] = wave ? [-1 + dx, 23] : [0, 27]
    sleeve(out, pal, P(2, 35), P(...wrist))
    stamp(out, pal, paw, ...P(wrist[0] - 3 + (wave ? dx : 0), wrist[1] - 6))
  }

  // floating icon
  const bob = s % 8 < 4 ? 0 : 1
  const ty = Math.max(0, dy + 2)
  switch (look.icon) {
    case 'heart':
      stamp(out, pal, ICONS.heart, RX, ty + 4 - (s % 6))
      break
    case 'z':
      stamp(out, pal, ICONS.z, RX, ty + 6 - (Math.floor(s / 2) % 4))
      stamp(out, pal, ICONS.z, RX + 3, ty + 1 - (Math.floor(s / 2) % 3))
      break
    case 'q':
      stamp(out, pal, ICONS.q, RX + 2, ty + 2 + bob)
      break
    case 'bang':
      stamp(out, pal, ICONS.bang, RX + 4, ty + 1 + bob)
      break
    case 'bulb':
      stamp(out, pal, ICONS.bulb, RX + 1, ty + 1 + bob)
      break
    case 'drop':
      stamp(out, pal, ICONS.drop, RX + 1, EYE_Y + dy - 4 + (s % 6))
      break
    case 'tear':
      // a tear running down from the left eye
      stamp(out, pal, ICONS.tear, EYE_X[0] + OX + 1, EYE_Y + dy + 4 + (s % 5))
      break
    case 'stars':
      for (const [x, y, k] of [
        [2, dy + 6, 0],
        [RX + 3, ty, 1],
        [GRID - 4, dy + 16, 2],
        [1, dy + 22, 3],
      ])
        if ((s + k) % 4 < 3) stamp(out, pal, ICONS.stars, x, y + ((s + k) % 2))
      break
  }
  return out
}
