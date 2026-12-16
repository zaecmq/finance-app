/**
 * Accent colours and background modes (Settings → Appearance).
 * The default (violet) keeps the hand-tuned colours from index.css; any other accent sets
 * --accent-base / --accent-2 and CSS derives the lighter / darker shades (see index.css).
 */
export type AccentId = 'violet' | 'blue' | 'teal' | 'green' | 'pink' | 'orange' | 'red' | 'custom'
export type BackgroundMode = 'glow' | 'flow' | 'plain'

/** base colour + a partner for gradients and the second light spot */
export const ACCENTS: Record<Exclude<AccentId, 'custom'>, { base: string; second: string }> = {
  violet: { base: '#8b5cf6', second: '#ec4899' },
  blue: { base: '#3b82f6', second: '#06b6d4' },
  teal: { base: '#14b8a6', second: '#3b82f6' },
  green: { base: '#22c55e', second: '#14b8a6' },
  pink: { base: '#ec4899', second: '#f97316' },
  orange: { base: '#f97316', second: '#facc15' },
  red: { base: '#ef4444', second: '#ec4899' },
}

const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v))

export function hexToRgb(hex: string): [number, number, number] | null {
  const m = hex.trim().match(/^#?([0-9a-f]{3}|[0-9a-f]{6})$/i)
  if (!m) return null
  const h = m[1].length === 3 ? [...m[1]].map((c) => c + c).join('') : m[1]
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)) as [number, number, number]
}

const toHex = (rgb: number[]) =>
  `#${rgb
    .map((v) =>
      Math.round(clamp(v, 0, 255))
        .toString(16)
        .padStart(2, '0'),
    )
    .join('')}`

/** WCAG relative luminance */
export function luminance(hex: string): number {
  const rgb = hexToRgb(hex)
  if (!rgb) return 0
  const [r, g, b] = rgb.map((v) => {
    const c = v / 255
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

/** text colour on top of the accent: white unless the accent is light (yellow, lime…) */
export const contrastOn = (hex: string) => (luminance(hex) > 0.36 ? '#10131a' : '#ffffff')

/** the same colour turned around the colour wheel (for a custom accent's partner) */
export function rotateHue(hex: string, deg: number): string {
  const rgb = hexToRgb(hex)
  if (!rgb) return hex
  const [r, g, b] = rgb.map((v) => v / 255)
  const max = Math.max(r, g, b)
  const min = Math.min(r, g, b)
  const l = (max + min) / 2
  const d = max - min
  let h = 0
  const s = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1))
  if (d !== 0) {
    if (max === r) h = ((g - b) / d) % 6
    else if (max === g) h = (b - r) / d + 2
    else h = (r - g) / d + 4
  }
  h = (h * 60 + deg + 360) % 360
  const c = (1 - Math.abs(2 * l - 1)) * s
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1))
  const m = l - c / 2
  const [r1, g1, b1] =
    h < 60
      ? [c, x, 0]
      : h < 120
        ? [x, c, 0]
        : h < 180
          ? [0, c, x]
          : h < 240
            ? [0, x, c]
            : h < 300
              ? [x, 0, c]
              : [c, 0, x]
  return toHex([(r1 + m) * 255, (g1 + m) * 255, (b1 + m) * 255])
}

export function accentColors(id: AccentId, custom: string): { base: string; second: string } {
  if (id !== 'custom') return ACCENTS[id]
  const base = hexToRgb(custom) ? custom : ACCENTS.violet.base
  return { base, second: rotateHue(base, 40) }
}

/** write the accent / background / gradient choice onto <html> */
export function applyLook(p: {
  accent: AccentId
  customAccent: string
  background: BackgroundMode
  gradient: boolean
}) {
  const el = document.documentElement
  const { base, second } = accentColors(p.accent, p.customAccent)
  if (p.accent === 'violet') {
    delete el.dataset.accent
    el.style.removeProperty('--accent-base')
    el.style.removeProperty('--accent-contrast')
  } else {
    el.dataset.accent = 'custom'
    el.style.setProperty('--accent-base', base)
    el.style.setProperty('--accent-contrast', contrastOn(base))
  }
  el.style.setProperty('--accent-2', second)
  el.dataset.bg = p.background
  if (p.gradient) el.dataset.grad = 'on'
  else delete el.dataset.grad
}
