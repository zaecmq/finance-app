import { describe, expect, it } from 'vitest'
import { formatMoney, isFiatCode, parseAmount, toMajor } from './money'

const nbsp = (s: string) => s.replace(/[  ]/g, ' ')

describe('parseAmount', () => {
  it('reads plain and comma/dot amounts', () => {
    expect(parseAmount('60')).toBe(6000)
    expect(parseAmount('60,5')).toBe(6050)
    expect(parseAmount('60.55')).toBe(6055)
    expect(parseAmount('1 234,56')).toBe(123456)
    expect(parseAmount('25000')).toBe(2500000)
  })

  it('keeps sign and rounds extra decimals', () => {
    expect(parseAmount('-150')).toBe(-15000)
    expect(parseAmount('+500')).toBe(50000)
    expect(parseAmount('0.105')).toBe(11)
    expect(parseAmount('0.104')).toBe(10)
  })

  it('avoids float errors', () => {
    expect(parseAmount('0.1')! + parseAmount('0.2')!).toBe(parseAmount('0.3'))
    expect(parseAmount('19.99')).toBe(1999)
  })

  it('rejects garbage', () => {
    expect(parseAmount('')).toBeNull()
    expect(parseAmount('abc')).toBeNull()
    expect(parseAmount('1.2.3')).toBeNull()
    expect(parseAmount('-')).toBeNull()
  })
})

describe('formatMoney', () => {
  it('formats hryvnia in Ukrainian', () => {
    expect(nbsp(formatMoney(123456, 'UAH'))).toBe('1 234,56 ₴')
    expect(nbsp(formatMoney(120000, 'UAH', { compactZeroFraction: true }))).toBe('1 200 ₴')
  })

  it('formats dollars in English and signs', () => {
    expect(formatMoney(150050, 'USD', { lang: 'en' })).toBe('$1,500.50')
    expect(formatMoney(5000, 'USD', { lang: 'en', signed: true })).toBe('+$50.00')
  })

  it('formats non-ISO currency', () => {
    expect(nbsp(formatMoney(10000, 'USDT'))).toBe('100,00 USDT')
  })

  it('converts to major units', () => {
    expect(toMajor(6050)).toBe(60.5)
  })
})

describe('isFiatCode', () => {
  it('accepts real currencies and rejects metals / crypto', () => {
    expect(isFiatCode('PLN')).toBe(true)
    expect(isFiatCode('GBP')).toBe(true)
    expect(isFiatCode('USDT')).toBe(false)
    expect(isFiatCode('XAU')).toBe(false)
    expect(isFiatCode('pln')).toBe(false)
  })
  it('formats any picked currency with its symbol', () => {
    expect(formatMoney(123456, 'PLN', { lang: 'en' })).toContain('1,234.56')
    expect(formatMoney(123456, 'PLN', { lang: 'en' })).not.toContain('PLN PLN')
  })
})
