import { describe, expect, it } from 'vitest'
import { cleanHistory, systemPrompt } from './ask'

describe('assistant prompt', () => {
  it('lists every reaction and action and asks for JSON', () => {
    const s = systemPrompt({ name: 'Зайко', lang: 'uk', summary: null })
    for (const r of ['celebrate', 'worried', 'shy', 'thinking']) expect(s).toContain(`- ${r}`)
    for (const a of ['open_monobank', 'add_expense', 'none']) expect(s).toContain(`- ${a}`)
    expect(s).toContain('"reaction"')
  })
  it('sends numbers only when allowed', () => {
    expect(systemPrompt({ name: 'Z', lang: 'uk', summary: null })).not.toContain('Дані користувача')
    expect(systemPrompt({ name: 'Z', lang: 'uk', summary: 'Загальний баланс: 1 ₴' })).toContain(
      'Дані користувача (підсумки):\nЗагальний баланс: 1 ₴',
    )
  })
})

describe('cleanHistory', () => {
  it('merges same-role turns and starts with the user', () => {
    expect(
      cleanHistory([
        { role: 'model', text: 'hi' },
        { role: 'user', text: 'a' },
        { role: 'user', text: 'b' },
        { role: 'model', text: '' },
        { role: 'model', text: 'ok' },
      ]),
    ).toEqual([
      { role: 'user', text: 'a\nb' },
      { role: 'model', text: 'ok' },
    ])
  })
})
