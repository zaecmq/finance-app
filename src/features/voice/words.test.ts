import { describe, expect, it } from 'vitest'
import { prepareSpoken, spokenToDigits } from './words'

describe('spoken numbers', () => {
  it('turns words into digits', () => {
    expect(spokenToDigits('кава шістдесят')).toBe('кава 60')
    expect(spokenToDigits("таксі сто п'ятдесят моно")).toBe('таксі 150 моно')
    expect(spokenToDigits('зарплата двадцять п’ять тисяч')).toBe('зарплата 25000')
    expect(spokenToDigits('оренда дві тисячі триста')).toBe('оренда 2300')
    expect(spokenToDigits('coffee sixty five')).toBe('coffee 65')
    expect(spokenToDigits('такси двести')).toBe('такси 200')
  })
  it('leaves digits and other words alone', () => {
    expect(spokenToDigits('кава 60 грн')).toBe('кава 60 грн')
  })
  it('splits "і" between operations', () => {
    expect(prepareSpoken('кава 60 і таксі 150')).toBe('кава 60; таксі 150')
    expect(prepareSpoken('кава шістдесят гривень та таксі сто')).toBe('кава 60 гривень; таксі 100')
    expect(prepareSpoken('кава і круасан 120')).toBe('кава і круасан 120')
  })
})
