import type { Reaction } from './store'
import { chibiGrid, chibiPalette, mix, type SkinId } from '../chibi/sprites'

/**
 * The assistant (19.12: it is the chibi the user picked — hare, cat, fox or penguin):
 * the bust of the same pixel character as on Home — ears, face, hoodie with strings — on a
 * 36×36 grid. Each reaction swaps the eyes, brows, mouth and blush, may add paws (waving,
 * covering the eyes) and a small floating icon.
 */
export const GRID = 36
/** the chibi sprite (28 wide) sits in the middle; 35 of its rows show (a bust) */
const OX = 4
const OY = 1
const ROWS_SHOWN = 35
/** left edge of the icons' corner (top right) */
const RX = GRID - 8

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
const SLEEVE = 'KjHHHhK'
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

export function renderHare(f: HareFrame): Cell[] {
  const look = LOOKS[f.reaction] ?? LOOKS.idle
  const skin = f.skin ?? 'hare'
  const penguin = skin === 'penguin'
  const g = chibiGrid(skin)
  const pal: Record<string, string> = { ...chibiPalette(skin, f.hoodie), ...EXTRA }
  pal.j = mix(f.hoodie, '#ffffff', 0.25)
  // the sprite moves up so the ears' tips are at the top of the frame: dy = sprite row → frame row
  const top = topRow(skin)
  const dy = OY - top

  // face (a penguin's is white, its mouth sits under the beak)
  const eyes = f.blink && look.eyes !== 'closed' && look.eyes !== 'heart' ? 'closed' : look.eyes
  setEyes(g, EYES[eyes], penguin ? 'W' : 'L')
  setMouth(g, MOUTHS[look.mouth], penguin ? MOUTH_TOP + 1 : MOUTH_TOP)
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

  const out: Cell[] = new Array(GRID * GRID).fill(null)
  for (let j = top; j < Math.min(g.length, top + ROWS_SHOWN); j++)
    for (let i = 0; i < 28; i++) {
      const c = g[j][i]
      if (c && c !== '.') out[(j + dy) * GRID + i + OX] = pal[c] ?? null
    }
  const paw = PAWS[skin] ?? PAW

  // paws
  const s = f.step
  if (look.paws === 'eyes') {
    // both paws over the eyes, the arms coming up across the chest
    for (const side of [0, 1]) {
      const px = side ? EYE_X[1] + OX - 2 : EYE_X[0] + OX - 2
      const py = EYE_Y + dy - 1
      for (let y = py + 5; y < GRID; y++) {
        const off = Math.floor((y - py - 5) / 2)
        stamp(out, pal, [SLEEVE], side ? px + off : px - off, y)
      }
      stamp(out, pal, paw, px, py)
    }
  } else if (look.paws === 'wave' || look.paws === 'point') {
    // one paw raised beside the head; waving rocks it left and right
    const dx = look.paws === 'wave' ? [0, 1, 2, 1][s % 4] : 1
    // beside the head, at the same height for every skin (the hare's sprite starts lowest)
    const pawY = (look.paws === 'wave' ? 14 : 19) + dy
    // the arm goes up from the shoulder at the bottom to the paw
    for (let y = pawY + 5; y < GRID; y++)
      stamp(
        out,
        pal,
        [SLEEVE],
        dx - 1 + Math.round(((y - pawY - 5) * (4 - dx)) / (GRID - pawY - 6)),
        y,
      )
    stamp(out, pal, paw, dx - 1, pawY)
  }

  // floating icon
  const bob = s % 8 < 4 ? 0 : 1
  switch (look.icon) {
    case 'heart':
      stamp(out, pal, ICONS.heart, RX, 6 - (s % 6))
      break
    case 'z':
      stamp(out, pal, ICONS.z, RX, 8 - (Math.floor(s / 2) % 4))
      stamp(out, pal, ICONS.z, RX + 3, 3 - (Math.floor(s / 2) % 3))
      break
    case 'q':
      stamp(out, pal, ICONS.q, RX + 2, 4 + bob)
      break
    case 'bang':
      stamp(out, pal, ICONS.bang, RX + 4, 3 + bob)
      break
    case 'bulb':
      stamp(out, pal, ICONS.bulb, RX + 1, 3 + bob)
      break
    case 'drop':
      stamp(out, pal, ICONS.drop, RX + 4, 15 + (s % 6))
      break
    case 'tear':
      // a tear running down from the left eye
      stamp(out, pal, ICONS.tear, EYE_X[0] + OX + 1, EYE_Y + dy + 4 + (s % 5))
      break
    case 'stars':
      for (const [x, y, k] of [
        [1, 5, 0],
        [RX + 3, 3, 1],
        [GRID - 3, 14, 2],
        [0, 17, 3],
      ])
        if ((s + k) % 4 < 3) stamp(out, pal, ICONS.stars, x, y + ((s + k) % 2))
      break
  }
  return out
}
