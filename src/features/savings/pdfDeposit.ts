/**
 * Fill a deposit from the text of a bank contract (PDF) — rule-based, no AI, no network.
 * It finds what it can and reports which fields were found; the user always reviews the form.
 * (Phase 7 can add a local AI fallback for unusual contracts.)
 */

export interface DepositGuess {
  principal?: number // minor units
  currency?: string
  rate?: number
  termMonths?: number
  startDate?: number
  endDate?: number
  capitalization?: boolean
  payout?: 'monthly' | 'end'
  bank?: string
  found: string[]
}

const num = (s: string) => Number(s.replace(/[\s ]/g, '').replace(',', '.'))

function parseDate(s: string): number | undefined {
  const m = s.match(/(\d{1,2})[./](\d{1,2})[./](\d{4})/)
  if (!m) return undefined
  const d = new Date(Number(m[3]), Number(m[2]) - 1, Number(m[1]))
  return Number.isNaN(d.getTime()) ? undefined : d.getTime()
}

const UA_MONTHS: Record<string, number> = {
  січ: 0,
  лют: 1,
  бер: 2,
  квіт: 3,
  трав: 4,
  черв: 5,
  лип: 6,
  серп: 7,
  верес: 8,
  жовт: 9,
  листоп: 10,
  груд: 11,
}

function parseWordDate(s: string): number | undefined {
  const m = s.match(/(\d{1,2})\s+([а-яіїєґ]+)\s+(\d{4})/i)
  if (!m) return undefined
  const key = Object.keys(UA_MONTHS).find((k) => m[2].toLowerCase().startsWith(k))
  return key === undefined
    ? undefined
    : new Date(Number(m[3]), UA_MONTHS[key], Number(m[1])).getTime()
}

const DATE = String.raw`(\d{1,2}[./]\d{1,2}[./]\d{4}|\d{1,2}\s+[а-яіїєґ]+\s+\d{4})`
const AMOUNT = String.raw`(\d{1,3}(?:[\s ]?\d{3})*(?:[.,]\d{1,2})?)`

const near = (text: string, label: string, value: string, gap = 80) =>
  new RegExp(`${label}[\\s\\S]{0,${gap}}?${value}`, 'i').exec(text)

export function parseDepositText(raw: string): DepositGuess {
  const text = raw.replace(/ /g, ' ').replace(/[ \t]+/g, ' ')
  const g: DepositGuess = { found: [] }

  // amount + currency
  const amount =
    near(
      text,
      String.raw`(?:сума|розмір)\s+(?:вкладу|депозиту|вкладу\s*\(депозиту\))`,
      AMOUNT + String.raw`\s*(грн|гривень|UAH|USD|дол[^\s]*|EUR|євро)?`,
    ) ?? new RegExp(`${AMOUNT}\\s*(грн|гривень|UAH|USD|доларів|EUR|євро)`, 'i').exec(text)
  if (amount) {
    const v = num(amount[1])
    if (v > 0) {
      g.principal = Math.round(v * 100)
      g.found.push('principal')
    }
    const c = (amount[2] ?? '').toLowerCase()
    g.currency = /usd|дол/.test(c) ? 'USD' : /eur|євро/.test(c) ? 'EUR' : c ? 'UAH' : undefined
    if (g.currency) g.found.push('currency')
  }
  if (!g.currency) {
    if (/долар(и|ів)?\s+США|\bUSD\b/i.test(text)) g.currency = 'USD'
    else if (/\bEUR\b|євро/i.test(text)) g.currency = 'EUR'
    else if (/гривн|грн|UAH/i.test(text)) g.currency = 'UAH'
    if (g.currency) g.found.push('currency')
  }

  // interest rate
  const rate =
    near(
      text,
      String.raw`(?:процентна|відсоткова)\s+ставка`,
      String.raw`(\d{1,2}(?:[.,]\d{1,3})?)\s*%`,
      120,
    ) ?? /(\d{1,2}(?:[.,]\d{1,3})?)\s*%\s*(?:річних|на\s+рік|річн)/i.exec(text)
  if (rate) {
    const v = num(rate[1])
    if (v > 0 && v < 100) {
      g.rate = v
      g.found.push('rate')
    }
  }

  // term
  const months = near(
    text,
    String.raw`(?:строк|термін)`,
    String.raw`(\d{1,3})\s*(?:\(\s*[а-яіїєґ'’\s]+\)\s*)?(?:місяц|міс\.)`,
    80,
  )
  const days = near(
    text,
    String.raw`(?:строк|термін)`,
    String.raw`(\d{2,4})\s*(?:\(\s*[а-яіїєґ'’\s]+\)\s*)?(?:дн|календарн)`,
    80,
  )
  if (months) {
    g.termMonths = Number(months[1])
    g.found.push('term')
  } else if (days) {
    g.termMonths = Math.max(1, Math.round(Number(days[1]) / 30.4))
    g.found.push('term')
  }

  // dates
  const start = near(
    text,
    String.raw`(?:дата\s+(?:розміщення|відкриття|початку|внесення)|з\s+дати)`,
    DATE,
    60,
  )
  const end = near(
    text,
    String.raw`(?:дата\s+(?:повернення|закінчення|завершення|припинення)|по\s+дату|до\s+дати)`,
    DATE,
    60,
  )
  const toMs = (s: string) => parseDate(s) ?? parseWordDate(s)
  if (start) g.startDate = toMs(start[1])
  if (end) g.endDate = toMs(end[1])
  if (!g.startDate) {
    const first = new RegExp(DATE, 'i').exec(text)
    if (first) g.startDate = toMs(first[1])
  }
  if (g.startDate) g.found.push('startDate')
  if (g.endDate && g.startDate && !g.termMonths) {
    const m = Math.round((g.endDate - g.startDate) / (30.44 * 86_400_000))
    if (m > 0) {
      g.termMonths = m
      g.found.push('term')
    }
  }

  // conditions
  if (/капіталіз/i.test(text)) {
    g.capitalization =
      !/без\s+капіталіз|капіталіз[а-яіїєґ]*(?:\s+[а-яіїєґ]+){0,2}\s*[:\-–]?\s*(?:не\s+(?:передбач|здійсн|застосов)|ні\b)/i.test(
        text,
      )
    g.found.push('capitalization')
  }
  if (/щомісяч/i.test(text)) {
    g.payout = 'monthly'
    g.found.push('payout')
  } else if (
    /в\s+кінці\s+строку|наприкінці\s+строку|в\s+день\s+повернення|в\s+кінці\s+терміну/i.test(text)
  ) {
    g.payout = 'end'
    g.found.push('payout')
  }

  // bank
  if (/монобанк|monobank|універсал\s*банк/i.test(text)) g.bank = 'monobank'
  else if (/приватбанк|privatbank/i.test(text)) g.bank = 'ПриватБанк'
  else if (/ощадбанк/i.test(text)) g.bank = 'Ощадбанк'
  else if (/пумб|pumb/i.test(text)) g.bank = 'ПУМБ'

  return g
}

/** Extract all text from a PDF file in the browser (the file never leaves the device). */
export async function pdfToText(file: File): Promise<string> {
  const pdfjs = await import('pdfjs-dist')
  const workerUrl = (await import('pdfjs-dist/build/pdf.worker.min.mjs?url')).default
  pdfjs.GlobalWorkerOptions.workerSrc = workerUrl
  const doc = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise
  const parts: string[] = []
  for (let p = 1; p <= Math.min(doc.numPages, 30); p++) {
    const page = await doc.getPage(p)
    const content = await page.getTextContent()
    parts.push(content.items.map((it) => ('str' in it ? it.str : '')).join(' '))
  }
  return parts.join('\n')
}
