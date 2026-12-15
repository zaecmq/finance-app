import { describe, expect, it } from 'vitest'
import { hashPin, isValidPin, verifyPin } from './pin'

describe('PIN', () => {
  it('hash is salted and verifies only the right PIN', async () => {
    const a = await hashPin('2580', 1000)
    const b = await hashPin('2580', 1000)
    expect(a.hash).not.toBe(b.hash) // different salt
    expect(a.length).toBe(4)
    expect(await verifyPin('2580', a)).toBe(true)
    expect(await verifyPin('2581', a)).toBe(false)
    expect(JSON.stringify(a)).not.toContain('2580')
  })
  it('4–6 digits only', () => {
    expect(isValidPin('1234')).toBe(true)
    expect(isValidPin('123456')).toBe(true)
    expect(isValidPin('123')).toBe(false)
    expect(isValidPin('12a4')).toBe(false)
  })
})
