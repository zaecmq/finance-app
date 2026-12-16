/**
 * What a receipt tells us: the total, when it was paid and where.
 * Ukrainian fiscal receipts carry a QR code with a link to the tax office
 * (cabinet.tax.gov.ua/cashregs/check?...&date=yyyyMMdd&time=HHmm[ss]&sm=123.45&fn=...),
 * which is exact; the printed text (OCR) is the fallback and gives the shop name.
 */
export interface ReceiptData {
  /** total, minor units (kopiyky) */
  amount?: number
  /** ms */
  date?: number
  store?: string
}

/** The fiscal QR link → total and date. null when it is not a receipt QR. */
export function parseFiscalQr(raw: string): ReceiptData | null {
  let url: URL
  try {
    url = new URL(raw.trim())
  } catch {
    return null
  }
  const q = url.searchParams
  if (!q.has('sm') && !/tax\.gov\.ua|sfs\.gov\.ua/i.test(url.hostname)) return null
  const out: ReceiptData = {}
  const sm = q.get('sm')
  if (sm) {
    const v = Number(sm.replace(',', '.').replace(/\s/g, ''))
    if (Number.isFinite(v) && v > 0) out.amount = Math.round(v * 100)
  }
  const d = q.get('date')
  if (d && /^\d{8}$/.test(d)) {
    const t = (q.get('time') ?? '').replace(/\D/g, '')
    const hh = Number(t.slice(0, 2) || 12)
    const mm = Number(t.slice(2, 4) || 0)
    const ss = Number(t.slice(4, 6) || 0)
    out.date = new Date(+d.slice(0, 4), +d.slice(4, 6) - 1, +d.slice(6, 8), hh, mm, ss).getTime()
  }
  return out.amount || out.date ? out : null
}

/** "1 234,56" / "1234.56" / "1 234.56 грн" → 123456 */
function money(s: string): number | undefined {
  const m = s.replace(/[\s ]/g, '').match(/(\d+)[.,](\d{2})(?!\d)/)
  if (!m) return undefined
  return Number(m[1]) * 100 + Number(m[2])
}

const TOTAL = /(до\s*сплати|сума\s*до\s*сплати|всього|разом|сума|итого|к\s*оплате|total)/i
const NOT_TOTAL = /(пдв|ндс|vat|решта|здача|знижк|акциз|готівк|картк|безгот|отримано)/i
const DATE = /(\d{2})[./-](\d{2})[./-](\d{2,4})(?:\D{1,3}(\d{2}):(\d{2})(?::(\d{2}))?)?/
// (no \b: it does not see Cyrillic letters as word characters)
const LEGAL = /^(тов|фоп|пп|прат|пат|ат|тзов|фо-п|ооо|ип)(?=[\s.«"])[\s.«"]*/i

// OCR mixes up Latin and Cyrillic letters that look the same ("TOB" for "ТОВ")
const LOOKALIKE: Record<string, string> = {
  A: 'А',
  B: 'В',
  C: 'С',
  E: 'Е',
  H: 'Н',
  I: 'І',
  K: 'К',
  M: 'М',
  O: 'О',
  P: 'Р',
  T: 'Т',
  X: 'Х',
  Y: 'У',
  a: 'а',
  c: 'с',
  e: 'е',
  i: 'і',
  o: 'о',
  p: 'р',
  x: 'х',
  y: 'у',
}
const fixLookalikes = (s: string) =>
  /[\u0400-\u04ff]/.test(s) ? s.replace(/[ABCEHIKMOPTXYaceiopxy]/g, (ch) => LOOKALIKE[ch] ?? ch) : s

/** Text recognised from the photo → total, date, shop. */
export function parseReceiptText(text: string): ReceiptData {
  const lines = text
    .split('\n')
    .map((l) => l.replace(/\s+/g, ' ').trim())
    .filter(Boolean)
  const out: ReceiptData = {}

  // total: the last "СУМА / ДО СПЛАТИ / ВСЬОГО" line with an amount (not VAT or change)
  for (let i = lines.length - 1; i >= 0 && out.amount === undefined; i--) {
    const l = lines[i]!
    if (!TOTAL.test(l) || NOT_TOTAL.test(l)) continue
    out.amount = money(l) ?? (lines[i + 1] ? money(lines[i + 1]!) : undefined)
  }
  // fallback: the largest amount on the receipt
  if (out.amount === undefined) {
    let best = 0
    for (const l of lines) {
      if (NOT_TOTAL.test(l)) continue
      const v = money(l)
      if (v && v > best && v < 100_000_000) best = v
    }
    if (best) out.amount = best
  }

  for (const l of lines) {
    const m = l.match(DATE)
    if (!m) continue
    const year = m[3]!.length === 2 ? 2000 + Number(m[3]) : Number(m[3])
    const day = Number(m[1])
    const month = Number(m[2])
    if (day < 1 || day > 31 || month < 1 || month > 12 || year < 2015 || year > 2100) continue
    out.date = new Date(
      year,
      month - 1,
      day,
      Number(m[4] ?? 12),
      Number(m[5] ?? 0),
      Number(m[6] ?? 0),
    ).getTime()
    break
  }

  // shop: the first line with real words, without "ТОВ"/"ФОП" and quotes
  for (const l of lines.slice(0, 6)) {
    if (/\d{5,}/.test(l) || /(чек|каса|касир|пн|ід|адреса|вул\.)/i.test(l)) continue
    const name = fixLookalikes(l)
      .replace(LEGAL, '')
      .replace(/[«»"„“”']/g, '')
      .replace(/\s{2,}/g, ' ')
      .trim()
    if ((name.match(/\p{L}/gu) ?? []).length >= 3) {
      out.store = name.length > 40 ? name.slice(0, 40) : name
      break
    }
  }
  return out
}
