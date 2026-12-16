import { describe, expect, it } from 'vitest'
import { accentColors, contrastOn, hexToRgb, rotateHue } from './palette'

describe('palette', () => {
  it('parses colours', () => {
    expect(hexToRgb('#8b5cf6')).toEqual([139, 92, 246])
    expect(hexToRgb('fff')).toEqual([255, 255, 255])
    expect(hexToRgb('nope')).toBeNull()
  })
  it('dark text only on light accents', () => {
    expect(contrastOn('#8b5cf6')).toBe('#ffffff')
    expect(contrastOn('#facc15')).toBe('#10131a')
  })
  it('rotating the hue keeps the colour valid and 360° comes back', () => {
    expect(rotateHue('#ff0000', 120)).toBe('#00ff00')
    expect(rotateHue('#3b82f6', 360)).toBe('#3b82f6')
  })
  it('a broken custom colour falls back to violet', () => {
    expect(accentColors('custom', 'zzz').base).toBe('#8b5cf6')
    expect(accentColors('custom', '#10b981').second).toMatch(/^#[0-9a-f]{6}$/)
  })
})
