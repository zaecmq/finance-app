import { describe, expect, it } from 'vitest'
import { parseFiscalQr, parseReceiptText } from './parse'

describe('fiscal QR', () => {
  it('reads total, date and time from the tax office link', () => {
    const r = parseFiscalQr(
      'https://cabinet.tax.gov.ua/cashregs/check?mac=001A&date=20220904&time=1130&id=45&sm=780.00&fn=3000898168',
    )
    expect(r?.amount).toBe(78_000)
    const d = new Date(r!.date!)
    expect([d.getFullYear(), d.getMonth() + 1, d.getDate()]).toEqual([2022, 9, 4])
    expect(new Date(r!.date!).getHours()).toBe(11)
    expect(new Date(r!.date!).getMinutes()).toBe(30)
  })
  it('works with seconds and the old domain', () => {
    const r = parseFiscalQr(
      'https://cabinet.sfs.gov.ua/cashregs/check?fn=1&id=2&date=20261215&time=235959&sm=1234.5',
    )
    expect(r?.amount).toBe(123_450)
    expect(new Date(r!.date!).getSeconds()).toBe(59)
  })
  it('ignores other QR codes', () => {
    expect(parseFiscalQr('https://example.com/promo')).toBeNull()
    expect(parseFiscalQr('просто текст')).toBeNull()
  })
})

describe('receipt text', () => {
  it('finds the total, date and shop on a typical receipt', () => {
    const text = `ТОВ «АТБ-МАРКЕТ»
м. Дніпро, вул. Шевченка 1
ПН 012345678901
Хліб 1 x 25,90 25,90 А
Молоко 2 x 42,50 85,00 А
ПДВ А 20% 18,48
СУМА 110,90
Картка 110,90
15.12.2026 18:42:10
ФІСКАЛЬНИЙ ЧЕК`
    const r = parseReceiptText(text)
    expect(r.amount).toBe(11_090)
    expect(r.store).toBe('АТБ-МАРКЕТ')
    expect(new Date(r.date!).getDate()).toBe(15)
    expect(new Date(r.date!).getHours()).toBe(18)
  })
  it('cleans OCR look-alike letters in the shop name', () => {
    expect(parseReceiptText('TOB «СІЛЬПО-ФУД»\nСУМА 10,00').store).toBe('СІЛЬПО-ФУД')
  })
  it('takes "до сплати" over VAT and change', () => {
    const r = parseReceiptText(
      'Сільпо\nВсього 1 250,00\nЗнижка 50,00\nДо сплати 1 200,00\nРешта 300,00',
    )
    expect(r.amount).toBe(120_000)
  })
  it('falls back to the largest amount', () => {
    expect(parseReceiptText('Кава 60,00\nКруасан 45,50').amount).toBe(6_000)
  })
})
