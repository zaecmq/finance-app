import { describe, expect, it } from 'vitest'
import { applyKey, prettyAmount } from './AmountPad'

const type = (keys: string, decimals = 2) =>
  [...keys].reduce((v, k) => applyKey(v, k, decimals), '')

describe('applyKey', () => {
  it('types numbers with a decimal comma', () => {
    expect(type('60')).toBe('60')
    expect(type('12,5')).toBe('12,5')
    expect(type(',5')).toBe('0,5')
  })
  it('limits decimals and ignores a second comma', () => {
    expect(type('1,234')).toBe('1,23')
    expect(type('1,2,3')).toBe('1,23')
    expect(type('5,', 0)).toBe('5')
  })
  it('replaces a leading zero and deletes', () => {
    expect(type('05')).toBe('5')
    expect(applyKey('123', 'del')).toBe('12')
  })
})

describe('prettyAmount', () => {
  it('groups thousands', () => {
    expect(prettyAmount('1234567,5')).toBe('1 234 567,5')
    expect(prettyAmount('')).toBe('0')
  })
})
