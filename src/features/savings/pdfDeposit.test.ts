import { describe, expect, it } from 'vitest'
import { parseDepositText } from './pdfDeposit'

const d = (y: number, m: number, day: number) => new Date(y, m - 1, day).getTime()

describe('parseDepositText', () => {
  it('reads a typical hryvnia contract', () => {
    const g = parseDepositText(`
      ДОГОВІР БАНКІВСЬКОГО ВКЛАДУ (ДЕПОЗИТУ) № 123
      АТ «УНІВЕРСАЛ БАНК» (monobank)
      1. Сума вкладу: 25 000,00 грн (двадцять п'ять тисяч гривень 00 копійок).
      2. Строк вкладу: 6 (шість) місяців. Дата розміщення вкладу: 14.12.2026.
      3. Процентна ставка за вкладом становить 15,5 % річних.
      4. Виплата процентів здійснюється щомісячно. Капіталізація процентів не передбачена.
    `)
    expect(g.principal).toBe(2_500_000)
    expect(g.currency).toBe('UAH')
    expect(g.termMonths).toBe(6)
    expect(g.rate).toBe(15.5)
    expect(g.startDate).toBe(d(2026, 12, 14))
    expect(g.payout).toBe('monthly')
    expect(g.capitalization).toBe(false)
    expect(g.bank).toBe('monobank')
  })

  it('dollar deposit, term in days, end date and capitalisation', () => {
    const g = parseDepositText(`
      Розмір депозиту 1 500 USD. Процентна ставка – 3 % річних.
      Строк вкладу 365 днів, з дати 01.02.2027 по дату 01.02.2028.
      Проценти капіталізуються щомісячно (капіталізація).
    `)
    expect(g.principal).toBe(150_000)
    expect(g.currency).toBe('USD')
    expect(g.rate).toBe(3)
    expect(g.termMonths).toBe(12)
    expect(g.startDate).toBe(d(2027, 2, 1))
    expect(g.endDate).toBe(d(2028, 2, 1))
    expect(g.capitalization).toBe(true)
  })

  it('returns nothing found for unrelated text', () => {
    expect(parseDepositText('Привіт, це просто текст').found).toEqual([])
  })
})
