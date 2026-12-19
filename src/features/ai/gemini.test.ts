import { describe, expect, it } from 'vitest'
import { askJson, parseJsonLoose, pickModel, thinkingSteps } from './gemini'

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

describe('thinkingSteps', () => {
  it('asks Gemini 3+ flash to think as little as possible, stepping up if refused', () => {
    expect(thinkingSteps('gemini-3.5-flash', 'parse')).toEqual([
      { thinkingLevel: 'minimal' },
      { thinkingLevel: 'low' },
      null,
    ])
    expect(thinkingSteps('gemini-3.8-flash', 'chat')).toEqual([{ thinkingLevel: 'low' }, null])
    expect(thinkingSteps('gemini-3.5-pro', 'parse')).toEqual([{ thinkingLevel: 'low' }, null])
  })
  it('uses a token budget on 2.5 flash and leaves older or pro models alone', () => {
    expect(thinkingSteps('gemini-2.5-flash', 'parse')).toEqual([{ thinkingBudget: 0 }, null])
    expect(thinkingSteps('gemini-2.5-pro', 'parse')).toEqual([null])
    expect(thinkingSteps('gemini-2.0-flash', 'chat')).toEqual([null])
  })
})

describe('askJson thinking', () => {
  it('sends a low thinking level and steps up when the model refuses it', async () => {
    const sent: unknown[] = []
    const orig = globalThis.fetch
    globalThis.fetch = (async (_url: string, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body))
      sent.push(body.generationConfig.thinkingConfig)
      if (body.generationConfig.thinkingConfig?.thinkingLevel === 'minimal')
        return new Response(
          JSON.stringify({ error: { message: 'thinking_level MINIMAL is not supported' } }),
          { status: 400 },
        )
      return new Response(
        JSON.stringify({ candidates: [{ content: { parts: [{ text: '{"ok":true}' }] } }] }),
      )
    }) as typeof fetch
    try {
      const base = { key: 'k', model: 'gemini-3.8-flash', system: 's', history: [] }
      expect(await askJson<{ ok: boolean }>({ ...base, fast: 'parse' })).toEqual({ ok: true })
      expect(sent).toEqual([{ thinkingLevel: 'minimal' }, { thinkingLevel: 'low' }])
      // remembered: the next request goes straight to what worked
      await askJson({ ...base, fast: 'parse' })
      expect(sent.at(-1)).toEqual({ thinkingLevel: 'low' })
      expect(sent).toHaveLength(3)
    } finally {
      globalThis.fetch = orig
    }
  })
})
