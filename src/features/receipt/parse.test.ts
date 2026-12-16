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
    expect(r.store).toBe('АТБ')
    expect(r.categoryKey).toBe('groceries')
    expect(new Date(r.date!).getDate()).toBe(15)
    expect(new Date(r.date!).getHours()).toBe(18)
  })
  it('cleans OCR look-alike letters in the shop name', () => {
    expect(parseReceiptText('TOB «ПРОДУКТИ БІЛЯ ДОМУ»\nСУМА 10,00').store).toBe(
      'ПРОДУКТИ БІЛЯ ДОМУ',
    )
    expect(parseReceiptText('TOB «СІЛЬПО-ФУД»\nСУМА 10,00').store).toBe('Сільпо')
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

  it('real OCR of a McDonald’s receipt photo (noisy): 274.00, 30.07.2020, McDonald’s', () => {
    const r = parseReceiptText(MCD_OCR)
    expect(r.amount).toBe(27_400)
    const d = new Date(r.date!)
    expect([d.getFullYear(), d.getMonth() + 1, d.getDate(), d.getHours()]).toEqual([
      2020, 7, 30, 16,
    ])
    expect(r.store).toBe("McDonald's")
    expect(r.categoryKey).toBe('cafe')
  })

  it('reads a bank payment slip (квитанція)', () => {
    const r = parseReceiptText(`Квитанція № 1234-5678
16 грудня 2026 р. 14:05
Платник: Заєць Денис
Отримувач: ТОВ «Київська обласна енергопостачальна компанія»
Призначення платежу: оплата за електроенергію, о/р 123456
Сума платежу 1 245,60 ₴
Комісія 0,00 ₴
Статус: Успішно`)
    expect(r.amount).toBe(124_560)
    const d = new Date(r.date!)
    expect([d.getFullYear(), d.getMonth() + 1, d.getDate(), d.getHours(), d.getMinutes()]).toEqual([
      2026, 12, 16, 14, 5,
    ])
    expect(r.store).toBe('Київська обласна енергопостачальна')
    expect(r.categoryKey).toBe('utilities')
  })

  it('bank-app slip with labels and values on separate lines', () => {
    const r = parseReceiptText(`Квитанція № 2026-12-16-7731
Дата і час
16 грудня 2026 р. 14:05
Платник
Заєць Денис Валерійович
Отримувач
ТОВ «Київські енергетичні послуги»
Сума платежу
1 245,60 ₴
Комісія
0,00 ₴`)
    expect(r.amount).toBe(124_560)
    expect(r.store).toBe('Київські енергетичні послуги')
  })

  it('does not take OCR noise for a shop name', () => {
    expect(parseReceiptText('ЕR J jіt ‘Наkfn Тальда пре ТТ\nСУМА 10,00').store).toBeUndefined()
  })

  it('payment slip: commission is not the total, "до сплати" wins', () => {
    const r = parseReceiptText('Сума 500,00 грн\nКомісія 5,00 грн\nРазом до сплати 505,00 грн')
    expect(r.amount).toBe(50_500)
  })
})

// what Tesseract really returned for a photographed McDonald's receipt (user's sample, 2020)
const MCD_OCR = `of EERO ga Юкрейн Лтд"
ще  Rant  QLENRD нка, і
BBNEkni ania: (050) 306-09-13
a he лінії:
:     влевон    x       "в
-800-50-15-79
7              07844526652  3
!      3H 11802401030 oH 3000530546
|           Калецький A. Kaca 25 с
| TTI HOMER ЗАМОВЛЕННЯ: ----
;     нини ЯНВ ВАНН,
|     ЩЕ ЯН ЯК   ЩЕ
i          Hi HE HEERNE HR HH
|     ЩЕ Не   gi #4 He
4           Я      ЩЕННЯ
ху          як HE BE ВВ ЯК HH           і
|           HRERE  RERER  BRHRH            /
| TATE ГОРІХ КЛАСІК                40.00 A
~ XENNI HIN YI3BYPIEP                         os
Що 2. X 45.00 2                     90.00 AF
4 x1 XM UI3BYPTEP
КНИГА XH 2. X 30.00 =            60.00 A
|x 1 CIK ЯБЛУЧНИЙ XH                     ;
© x 1 КАРТОПЛЯ OPI HAM XM                 |
x 1 XH YI3BYPTEP                        Ех
© x 1 СІК ЯБЛУЧНИЙ XM                      /»
x_ 1 КАРТОПЛЯ ОРІ МАЛ. XH                 =
~ YI3BYPTEP                       29.00 A |
HAN КАРТОПЛЯ. OPI                 25.00 ©
| -coyC кетчуп                 9.000 Ж
| КОКА-КОЛА EKOHOH                 21.000 В
"Сумна             274.00 ©
|                MBA A = 20.00% 45.67   I
Картка             274.00 &=
Транзакція ЮК:                          |
021281781451                               |
Вт OUARBAHK                                | |
ID ТЕРМІНАЛА: 51702602                    es
~ ID TOUKH с 21700106                     ре
|               UEK 117                        #
|            ОПЛАТА. ТОВАРУ                      з
СУМ:                  274.00 TPH
J              УСПІШНО                        |
КОД ВІДПОВІДІ: 00
3 МІ58 INFINITE                 119           E
| A441XXXXXXKX8323            XX/XX            :
             A000000003101        i
KOA АВТОРИЗАЦІЇ:           024044           5
| НОМЕР NOCHNAHHA: 021281781451           4
ПОРЯД. НОМЕР:               000125           i
НОМЕР ЦИКЛУ:                 000210            і
| ДАТА: 30/07/2020 Час: 16:02:46           і
;  Ingenico Group. TEB0193. 11/06/19             з
© Поділись з нами своїми врахеннями    ’
від лу nctellus. con jas        2
;     Ш KO     ONUTYBAHHA:                   і
Ball 79-NaKkN- NaF                           :
| ree
|   0001    МакДональдз k 72  LEE
є        ВДЯЧНІ ЗА ВІЗИТ!            :
by        ул. Redan go vy            !
| ФІСКАЛЬНИЙ ЧЕК py
`
