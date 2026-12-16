/**
 * What a receipt or a payment slip ("квитанція") tells us: the total, when it was paid and where / to whom.
 * Ukrainian fiscal receipts carry a QR code with a link to the tax office
 * (cabinet.tax.gov.ua/cashregs/check?...&date=yyyyMMdd&time=HHmm[ss]&sm=123.45&fn=...),
 * which is exact; the printed text (OCR) is the fallback and gives the shop name.
 * OCR is noisy ("Сумна", "TPH" for "ГРН"), so the total is chosen by evidence, not by one keyword.
 */
export interface ReceiptData {
  /** total, minor units (kopiyky) */
  amount?: number
  /** ms */
  date?: number
  /** shop or payee */
  store?: string
  /** built-in category key when the shop is a well-known chain */
  categoryKey?: string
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

/** every "1 234,56" / "1234.56" in a line → minor units */
function amounts(line: string): number[] {
  const out: number[] = []
  const re = /(\d{1,3}(?:[  ]\d{3})+|\d+)[.,](\d{2})(?!\d)/g
  for (const m of line.matchAll(re))
    out.push(Number(m[1]!.replace(/[  ]/g, '')) * 100 + Number(m[2]))
  return out
}

// the line names the amount to pay (tolerant to OCR mistakes: "Сумна", "СУМ:", "CYMA")
const TO_PAY =
  /(до\s*сплат|до\s*оплат|сплачено|оплачено|к\s*оплате|разом\s*до|всього\s*до|итого|total)/i
const SUM = /(с\s*[уy]\s*[мmнhn]\s*[аa:]|с\s*[уy]\s*[мm]|cyma|сума|всього|разом|итог|amount)/i
// the money was paid this way / currency next to it ("TPH" is how OCR reads "ГРН")
const PAID = /(картк|готівк|безгот|оплат|сплат|грн|грh|трн|tph|uah|₴)/i
const NOT_TOTAL =
  /(пдв|ндс|vat|решта|здача|знижк|акциз|комісі|комисс|податок|бонус|кешбек|баланс|залишок)/i

const MONTHS: Record<string, number> = {
  січ: 1,
  лют: 2,
  бер: 3,
  кві: 4,
  тра: 5,
  чер: 6,
  лип: 7,
  сер: 8,
  вер: 9,
  жов: 10,
  лис: 11,
  гру: 12,
  янв: 1,
  фев: 2,
  мар: 3,
  апр: 4,
  мая: 5,
  май: 5,
  июн: 6,
  июл: 7,
  авг: 8,
  сен: 9,
  окт: 10,
  ноя: 11,
  дек: 12,
  jan: 1,
  feb: 2,
  mar: 3,
  apr: 4,
  may: 5,
  jun: 6,
  jul: 7,
  aug: 8,
  sep: 9,
  oct: 10,
  nov: 11,
  dec: 12,
}
const DATE_NUM =
  /(?<![\d-])(\d{2})[./-](\d{2})[./-](\d{4}|\d{2}(?![\d-]))(?:\D{1,12}?(\d{1,2}):(\d{2})(?::(\d{2}))?)?/
const DATE_WORDS =
  /(\d{1,2})\s+([a-zа-яіїєґ]{3,})\.?\s+(\d{4})(?:\D{1,12}?(\d{1,2}):(\d{2})(?::(\d{2}))?)?/i

// legal forms before the name: ТОВ, ФОП, ПІІ, ДП…
const LEGAL = /^(тов|фоп|пп|піі|дп|кп|прат|пат|ат|тзов|фо-п|ооо|ип|llc)(?=[\s.«"])[\s.«"]*/i
const PAYEE_LABEL = /^(отримувач|одержувач|получатель|recipient|payee)\s*:?\s*$/i
// labels of a bank slip, never a shop name
const LABEL =
  /^(квитанці|дата|час|платник|відправник|призначення|сума|комісі|статус|номер|рахунок|картка|отримувач|одержувач)/i
const PAYEE =
  /^(отримувач|одержувач|получатель|recipient|payee|магазин|merchant|продавець)\s*[:-]?\s*(.+)$/i

/** well-known chains: found even in a badly recognised receipt, and give the category */
/** a short name as a whole word (not inside OCR noise like "xATBz") */
const word = (alt: string) => new RegExp(`(?<![\\p{L}\\d])(${alt})(?![\\p{L}\\d])`, 'iu')
const BRANDS: [RegExp, string, string][] = [
  [word('атб|atb|атб[\\s-]*маркет|atb[\\s-]*market'), 'АТБ', 'groceries'],
  [/сільпо|silpo/i, 'Сільпо', 'groceries'],
  [word('фора|fora'), 'Фора', 'groceries'],
  [/novus|новус/i, 'Novus', 'groceries'],
  [/ашан|auchan/i, 'Ашан', 'groceries'],
  [/metro\s*cash|метро\s*кеш/i, 'Metro', 'groceries'],
  [/varus|варус/i, 'Varus', 'groceries'],
  [/таврі[яй]\s*в|tavria/i, 'Таврія В', 'groceries'],
  [/велмарт|velmart/i, 'Велмарт', 'groceries'],
  [/копійочк/i, 'Копійочка', 'groceries'],
  [/близенько/i, 'Близенько', 'groceries'],
  [word('rost|рост'), 'Рост', 'groceries'],
  [/лоток/i, 'Лоток', 'groceries'],
  [/макдональд|mcdonald|мак\s*дональд|дональдз|[кk]дональд/i, "McDonald's", 'cafe'],
  [word('kfc|кфс'), 'KFC', 'cafe'],
  [/пузата\s*хата/i, 'Пузата хата', 'cafe'],
  [/львівськ\w*\s*круасан/i, 'Львівські круасани', 'cafe'],
  [/aroma\s*kava|арома\s*кава/i, 'Aroma Kava', 'cafe'],
  [/starbucks|старбакс/i, 'Starbucks', 'cafe'],
  [/glovo/i, 'Glovo', 'cafe'],
  [word('wog|вог'), 'WOG', 'car'],
  [word('okko|окко'), 'OKKO', 'car'],
  [/socar|сокар/i, 'SOCAR', 'car'],
  [word('upg'), 'UPG', 'car'],
  [/укрнафт|ukrnafta/i, 'Укрнафта', 'car'],
  [/epicentr|епіцентр/i, 'Епіцентр', 'home'],
  [/нова\s*лінія|nova\s*linia/i, 'Нова Лінія', 'home'],
  [/jysk/i, 'JYSK', 'home'],
  [/rozetka|розетка/i, 'Rozetka', 'tech'],
  [/comfy|комфі/i, 'Comfy', 'tech'],
  [/фокстрот|foxtrot/i, 'Фокстрот', 'tech'],
  [word('алло|allo'), 'АЛЛО', 'tech'],
  [/цитрус|citrus/i, 'Цитрус', 'tech'],
  [word('eva|єва'), 'EVA', 'beauty'],
  [/watsons|ватсонс/i, 'Watsons', 'beauty'],
  [/prostor|простор/i, 'Prostor', 'beauty'],
  [/аптек|apteka|подорожник|аптека\s*доброго\s*дня|бажаємо\s*здоров/i, 'Аптека', 'health'],
  [/аврора|avrora/i, 'Аврора', 'household'],
  [/нова\s*пошта|nova\s*poshta/i, 'Нова пошта', 'other'],
  [/укрпошт/i, 'Укрпошта', 'other'],
  [/uklon|уклон/i, 'Uklon', 'transport'],
  [word('bolt|болт'), 'Bolt', 'transport'],
  [/укрзалізниц|uz\.gov/i, 'Укрзалізниця', 'travel'],
  [/zara\b|h&m|reserved|lc\s*waikiki|sinsay/i, '', 'clothes'],
  [
    /(київ|львів|дніпро|харків|одес)\w*\s*(енерго|газ|водоканал)|енергозбут|енергопостач|електроенерг|газопостач|газзбут|теплопостач|водопостач|водоканал|нафтогаз|комунальн|осбб|квартплат|yasno|ясно\b|дтек|теплоенерго|облгаз/i,
    '',
    'utilities',
  ],
  [
    /київстар|kyivstar|vodafone|водафон|lifecell|лайфсел|воля\b|тріолан|triolan|укртелеком/i,
    '',
    'mobile',
  ],
]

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
  /[Ѐ-ӿ]/.test(s) ? s.replace(/[ABCEHIKMOPTXYaceiopxy]/g, (ch) => LOOKALIKE[ch] ?? ch) : s

/** looks like words, not OCR noise: mostly letters, at least one 4-letter word */
function readable(s: string): boolean {
  const letters = (s.match(/\p{L}/gu) ?? []).length
  if (letters < 4 || letters / s.replace(/\s/g, '').length < 0.75 || !/\p{L}{4,}/u.test(s))
    return false
  // OCR noise mixes alphabets inside one word ("Наkfn"); real names do not
  const fixed = fixLookalikes(s)
  return !fixed.split(/\s+/).some((w) => /[a-z]/i.test(w) && /[\u0400-\u04ff]/.test(w))
}

function cleanName(s: string): string {
  const name = fixLookalikes(s)
    .replace(LEGAL, '')
    .replace(/[«»"„“”']/g, '')
    .replace(/\s{2,}/g, ' ')
    .trim()
  if (name.length <= 40) return name
  // cut long names at a word, not in the middle of it
  const cut = name.slice(0, 40)
  return (cut.lastIndexOf(' ') > 15 ? cut.slice(0, cut.lastIndexOf(' ')) : cut).trim()
}

function toDate(y: number, mo: number, d: number, h?: string, mi?: string, s?: string) {
  if (d < 1 || d > 31 || mo < 1 || mo > 12 || y < 2015 || y > 2100) return undefined
  return new Date(y, mo - 1, d, Number(h ?? 12), Number(mi ?? 0), Number(s ?? 0)).getTime()
}

/** Text recognised from the photo → total, date, shop / payee. */
export function parseReceiptText(text: string): ReceiptData {
  const lines = text
    .split('\n')
    .map((l) => l.replace(/\s+/g, ' ').trim())
    .filter(Boolean)
  const out: ReceiptData = {}

  // ---- total: score every amount by what is written around it
  const score = new Map<number, number>()
  const seen = new Map<number, number>()
  lines.forEach((l, i) => {
    const vals = amounts(l)
    if (!vals.length) return
    const bad = NOT_TOTAL.test(l)
    const fixed = fixLookalikes(l)
    const has = (re: RegExp) => re.test(l) || re.test(fixed)
    let s = 0
    if (has(TO_PAY)) s += 5
    else if (has(SUM)) s += 3
    if (has(PAID)) s += 2
    if (bad) s -= 8
    // a little weight to the bottom half, where totals are
    if (i > lines.length / 2) s += 0.5
    for (const v of vals) {
      if (v <= 0 || v >= 100_000_000) continue
      seen.set(v, (seen.get(v) ?? 0) + (bad ? 0 : 1))
      score.set(v, Math.max(score.get(v) ?? -Infinity, s))
    }
  })
  let best: { v: number; s: number } | undefined
  for (const [v, s0] of score) {
    // the same sum printed several times (total, card, bank slip) is the total
    const s = s0 + ((seen.get(v) ?? 1) - 1) * 2
    if (!best || s > best.s || (s === best.s && v > best.v)) best = { v, s }
  }
  if (best && best.s > -5) out.amount = best.v

  // ---- date (numbers or "16 грудня 2026")
  for (const l of lines) {
    const n = l.match(DATE_NUM)
    if (n) {
      const y = n[3]!.length === 2 ? 2000 + Number(n[3]) : Number(n[3])
      const d = toDate(y, Number(n[2]), Number(n[1]), n[4], n[5], n[6])
      if (d) {
        out.date = d
        break
      }
    }
    const w = l.match(DATE_WORDS)
    if (w) {
      const mo = MONTHS[w[2]!.toLowerCase().slice(0, 3)]
      const d = mo ? toDate(Number(w[3]), mo, Number(w[1]), w[4], w[5], w[6]) : undefined
      if (d) {
        out.date = d
        break
      }
    }
  }

  // ---- shop / payee
  const all = lines.join('\n')
  const brand = BRANDS.find(([re]) => re.test(all) || re.test(fixLookalikes(all)))
  if (brand) {
    if (brand[1]) out.store = brand[1]
    out.categoryKey = brand[2]
  }
  if (!out.store) {
    // a payment slip names the payee — on the same line or on the next one (bank apps)
    for (let i = 0; i < lines.length; i++) {
      const l = lines[i]!
      const m = l.match(PAYEE)
      if (m && readable(m[2]!)) {
        out.store = cleanName(m[2]!)
        break
      }
      if (PAYEE_LABEL.test(l) && lines[i + 1] && readable(lines[i + 1]!)) {
        out.store = cleanName(lines[i + 1]!)
        break
      }
    }
  }
  if (!out.store) {
    // a name in quotes at the top, else the first readable line
    for (const l of lines.slice(0, 6)) {
      const q = l.match(/[«"„“]([^»"”]{3,})[»"”]/)
      if (q && readable(q[1]!)) {
        out.store = cleanName(q[1]!)
        break
      }
    }
  }
  if (!out.store) {
    for (const l of lines.slice(0, 6)) {
      if (
        /\d{5,}/.test(l) ||
        /(чек|каса|касир|пн\b|ід\b|адреса|вул\.|тел)/i.test(l) ||
        LABEL.test(l)
      )
        continue
      if (readable(l)) {
        out.store = cleanName(l)
        break
      }
    }
  }
  return out
}
