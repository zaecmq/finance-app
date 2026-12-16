/**
 * Spoken numbers → digits, so "кава шістдесят, таксі сто п'ятдесят" works like "кава 60, таксі 150".
 * Speech recognition usually gives digits already; this covers the cases when it does not.
 * Also "кава 60 і таксі 150" → two operations.
 */
const UNITS: Record<string, number> = {
  // uk
  нуль: 0,
  один: 1,
  одна: 1,
  одну: 1,
  два: 2,
  дві: 2,
  три: 3,
  чотири: 4,
  "п'ять": 5,
  шість: 6,
  сім: 7,
  вісім: 8,
  "дев'ять": 9,
  десять: 10,
  одинадцять: 11,
  дванадцять: 12,
  тринадцять: 13,
  чотирнадцять: 14,
  "п'ятнадцять": 15,
  шістнадцять: 16,
  сімнадцять: 17,
  вісімнадцять: 18,
  "дев'ятнадцять": 19,
  двадцять: 20,
  тридцять: 30,
  сорок: 40,
  "п'ятдесят": 50,
  шістдесят: 60,
  сімдесят: 70,
  вісімдесят: 80,
  "дев'яносто": 90,
  сто: 100,
  двісті: 200,
  триста: 300,
  чотириста: 400,
  "п'ятсот": 500,
  шістсот: 600,
  сімсот: 700,
  вісімсот: 800,
  "дев'ятсот": 900,
  // ru
  ноль: 0,
  одно: 1,
  две: 2,
  четыре: 4,
  пять: 5,
  шесть: 6,
  семь: 7,
  восемь: 8,
  девять: 9,
  одиннадцать: 11,
  двенадцать: 12,
  тринадцать: 13,
  четырнадцать: 14,
  пятнадцать: 15,
  шестнадцать: 16,
  семнадцать: 17,
  восемнадцать: 18,
  девятнадцать: 19,
  двадцать: 20,
  тридцать: 30,
  пятьдесят: 50,
  шестьдесят: 60,
  семьдесят: 70,
  восемьдесят: 80,
  девяносто: 90,
  двести: 200,
  четыреста: 400,
  пятьсот: 500,
  шестьсот: 600,
  семьсот: 700,
  восемьсот: 800,
  девятьсот: 900,
  // en
  zero: 0,
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
  eleven: 11,
  twelve: 12,
  thirteen: 13,
  fourteen: 14,
  fifteen: 15,
  sixteen: 16,
  seventeen: 17,
  eighteen: 18,
  nineteen: 19,
  twenty: 20,
  thirty: 30,
  forty: 40,
  fifty: 50,
  sixty: 60,
  seventy: 70,
  eighty: 80,
  ninety: 90,
}
const THOUSAND = /^(тисяч[аіу]?|тысяч[аиу]?|thousand)$/
const HUNDRED_EN = 'hundred'

const norm = (w: string) => w.toLowerCase().replace(/[’ʼ`]/g, "'")

export function spokenToDigits(text: string): string {
  const words = text.split(/(\s+)/) // keep the spaces
  const out: string[] = []
  let total = 0
  let current = 0
  let inNumber = false
  let pendingSpace = ''
  const flush = () => {
    if (inNumber) out.push(String(total + current))
    total = 0
    current = 0
    inNumber = false
  }
  for (const tok of words) {
    if (/^\s+$/.test(tok)) {
      if (inNumber) pendingSpace = tok
      else out.push(tok)
      continue
    }
    const w = norm(tok)
    const v = UNITS[w]
    if (v !== undefined) {
      inNumber = true
      current += v
      pendingSpace = ''
    } else if (inNumber && w === HUNDRED_EN) {
      current = (current || 1) * 100
    } else if (THOUSAND.test(w)) {
      inNumber = true
      total += (current || 1) * 1000
      current = 0
      pendingSpace = ''
    } else {
      flush()
      if (pendingSpace) out.push(pendingSpace)
      pendingSpace = ''
      out.push(tok)
    }
  }
  flush()
  return out.join('')
}

/** "кава 60 і таксі 150" → "кава 60; таксі 150" (quick input splits on ";") */
export function splitSpokenList(text: string): string {
  return text.replace(
    /(\d[\d.,]*(?:\s*(?:грн|гривень|гривні|гривня|₴|\$|€|доларів|долари|євро|баксів))?)\s+(?:і|й|та|и|and|а ще|ще)\s+/gi,
    '$1; ',
  )
}

export const prepareSpoken = (text: string) => splitSpokenList(spokenToDigits(text.trim()))
