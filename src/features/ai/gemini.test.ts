import { describe, expect, it } from 'vitest'
import { parseJsonLoose, pickModel } from './gemini'

describe('gemini helpers', () => {
  it('picks the newest stable flash model (not lite, not pro)', () => {
    const id = pickModel([
      { id: 'gemini-2.5-flash', label: '' },
      { id: 'gemini-3.5-flash-lite', label: '' },
      { id: 'gemini-3.5-flash', label: '' },
      { id: 'gemini-3.5-pro', label: '' },
      { id: 'gemini-3.7-flash-preview-09-2026', label: '' },
    ])
    // previews can disappear or be missing on the free tier → the newest stable one
    expect(id).toBe('gemini-3.5-flash')
  })
  it('prefers stable over preview of the same version', () => {
    expect(
      pickModel([
        { id: 'gemini-3.5-flash-preview', label: '' },
        { id: 'gemini-3.5-flash', label: '' },
      ]),
    ).toBe('gemini-3.5-flash')
  })
  it('reads JSON even wrapped in text or code fences', () => {
    expect(parseJsonLoose<{ a: number }>('```json\n{"a":1}\n```').a).toBe(1)
    expect(parseJsonLoose<{ a: number }>('Ось: {"a":2} — готово').a).toBe(2)
  })
})
