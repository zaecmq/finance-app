import { format } from 'date-fns'
import { getSetting } from '../../shared/db/settings'
import type { Account, Category, TransactionType } from '../../shared/db/types'
import { composeDate } from '../../shared/lib/dates'
import { decimalsOf } from '../../shared/lib/money'
import { convert, type RatesToUAH } from '../../shared/lib/rates'
import { fallbackModel, LockedKeyError, NoKeyError } from '../assistant/ask'
import type { QuickDraft } from '../quick/parse'
import { hasSecret, readSecret } from '../security/secrets'
import { AiError, askJson, NotJsonError, type Part } from './gemini'

/**
 * The "ШІ" button: Gemini turns a free-form phrase (typed or spoken) or a photo of a receipt
 * into ready operations for the quick-input preview. Only what the user sends goes out:
 * the phrase or the photo, plus the names of their accounts and categories (no balances).
 */

export interface AiContext {
  accounts: Account[]
  categories: Category[]
  /** shown names of categories (built-ins are translated) */
  catName: (c: Category) => string
  defaultAccountId: string | null
  rates: RatesToUAH | undefined
  lang: string
  now?: number
}

interface AiItem {
  type?: string
  amount?: number | string
  currency?: string
  accountId?: string
  toAccountId?: string
  categoryId?: string
  date?: string
  note?: string
  cashback?: number | string
}

export interface AiReceipt {
  kind: 'receipt' | 'bill' | 'other'
  store: string
  /** ms, if the receipt shows a date */
  date?: number
  total: number
  currency: string
  categoryId?: string
  items: { name: string; amount: number; categoryId?: string }[]
}

const LANG: Record<string, string> = { uk: 'українською', en: 'English', ru: 'русском' }

async function keyAndModel(): Promise<{ key: string; model: string }> {
  const key = await readSecret('ai.gemini')
  if (!key) {
    if (await hasSecret('ai.gemini')) throw new LockedKeyError('key locked by PIN')
    throw new NoKeyError('no key')
  }
  const model = await getSetting('ai.model')
  if (!model) throw new AiError('no model', 'model')
  return { key, model }
}

/** one JSON answer; an overloaded or missing model → once more with another fast one */
async function ask<T>(system: string, text: string, attach?: Part[]): Promise<T> {
  const { key, model } = await keyAndModel()
  const req = (m: string) =>
    askJson<T>({ key, model: m, system, history: [{ role: 'user', text }], attach, fast: 'parse' })
  try {
    return await req(model)
  } catch (e) {
    if (e instanceof AiError && (e.kind === 'busy' || e.kind === 'model')) {
      const other = await fallbackModel(key, model)
      if (other) return req(other)
    }
    if (e instanceof NotJsonError) throw new AiError('not json', 'other')
    throw e
  }
}

const num = (v: unknown) => {
  const n =
    typeof v === 'number'
      ? v
      : Number(
          String(v ?? '')
            .replace(',', '.')
            .replace(/\s/g, ''),
        )
  return Number.isFinite(n) ? n : 0
}
const toMinor = (major: number, cur: string) => Math.round(major * 10 ** decimalsOf(cur))
const dayOf = (s: string | undefined, now: number) =>
  s && /^\d{4}-\d{2}-\d{2}$/.test(s) ? composeDate(s) : now

function listsFor(ctx: AiContext) {
  const accounts = ctx.accounts
    .filter((a) => !a.archived && !a.deletedAt)
    .map((a) => `${a.id} | ${a.name} | ${a.currency}`)
    .join('\n')
  const cats = (kind: 'expense' | 'income') =>
    ctx.categories
      .filter((c) => c.kind === kind && !c.deletedAt)
      .map((c) => `${c.id} | ${ctx.catName(c)}`)
      .join('\n')
  return { accounts, expense: cats('expense'), income: cats('income') }
}

/** an item from the AI → a draft the quick-input preview understands (ids checked) */
export function itemToDraft(it: AiItem, ctx: AiContext): QuickDraft | null {
  const now = ctx.now ?? Date.now()
  const live = ctx.accounts.filter((a) => !a.archived && !a.deletedAt)
  const byId = new Map(live.map((a) => [a.id, a]))
  const type: TransactionType = it.type === 'income' || it.type === 'transfer' ? it.type : 'expense'
  const acc =
    (it.accountId && byId.get(it.accountId)) ||
    (ctx.defaultAccountId && byId.get(ctx.defaultAccountId)) ||
    live[0]
  const major = Math.abs(num(it.amount))
  if (!acc || !(major > 0)) return null
  const typed = (it.currency || acc.currency).toUpperCase()
  let amount = toMinor(major, typed)
  let converted: QuickDraft['converted']
  if (typed !== acc.currency) {
    const v = convert(amount, typed, acc.currency, ctx.rates)
    if (v === null) return null
    converted = { amount, currency: typed }
    amount = v
  }
  const kind = type === 'income' ? 'income' : 'expense'
  const cat = ctx.categories.find((c) => c.id === it.categoryId && c.kind === kind)
  const to = type === 'transfer' && it.toAccountId ? byId.get(it.toAccountId) : undefined
  const cb = type === 'expense' ? toMinor(Math.abs(num(it.cashback)), acc.currency) : 0
  return {
    text: it.note ?? '',
    type,
    accountId: acc.id,
    toAccountId: to?.id,
    toAmount:
      to && to.currency !== acc.currency
        ? (convert(amount, acc.currency, to.currency, ctx.rates) ?? undefined)
        : undefined,
    amount,
    currency: acc.currency,
    categoryId: type === 'transfer' ? undefined : cat?.id,
    note: (it.note ?? '').trim().slice(0, 120),
    date: dayOf(it.date, now),
    words: [],
    converted,
    ...(cb > 0 ? { cashback: cb } : {}),
  }
}

/** free-form phrase → operations */
export async function aiParseText(text: string, ctx: AiContext): Promise<QuickDraft[]> {
  const now = ctx.now ?? Date.now()
  const l = listsFor(ctx)
  const system = `Ти розбираєш записи витрат і доходів для додатку особистого бюджету.
Сьогодні ${format(now, 'yyyy-MM-dd (EEEE)')}. Відносні дати («вчора», «позавчора», «в понеділок») рахуй від сьогодні.
Рахунки (id | назва | валюта):
${l.accounts}
Рахунок за замовчуванням: ${ctx.defaultAccountId ?? 'перший у списку'}.
Категорії витрат (id | назва):
${l.expense}
Категорії доходів (id | назва):
${l.income}

Поверни ОДИН JSON без іншого тексту:
{"items":[{"type":"expense|income|transfer","amount":число у звичайних одиницях (не копійках),"currency":"код валюти, у якій названо суму","accountId":"id","toAccountId":"id лише для переказу","categoryId":"id з відповідного списку","date":"YYYY-MM-DD","note":"коротко, що це (магазин, товар, від кого) ${LANG[ctx.lang] ?? 'українською'}","cashback":число або 0}]}
Правила: кожна окрема покупка чи надходження — окремий запис. «кешбек N» поруч із витратою — поле cashback цієї витрати, а не окремий запис. Якщо рахунок не названо — рахунок за замовчуванням. Валюту бери з фрази ($, євро, usdt), інакше валюту рахунку. Повернення боргу мені — income, я віддав борг — expense, із поясненням у note. Переказ між моїми рахунками — transfer. Категорію бери завжди з відповідного списку (повернення боргу — найближча до «Повернення» чи «Інше»). Нічого не вигадуй: якщо суми немає — пропусти запис.`
  const r = await ask<{ items?: AiItem[] }>(system, text)
  return (r.items ?? []).map((it) => itemToDraft(it, ctx)).filter((d): d is QuickDraft => !!d)
}

/** a photo of a receipt or a bill → what is on it */
export async function aiReadReceipt(base64: string, ctx: AiContext): Promise<AiReceipt> {
  const now = ctx.now ?? Date.now()
  const l = listsFor(ctx)
  const system = `На фото — касовий чек або квитанція (комуналка, інтернет тощо). Прочитай його для додатку бюджету.
Сьогодні ${format(now, 'yyyy-MM-dd')}.
Категорії витрат (id | назва):
${l.expense}

Поверни ОДИН JSON без іншого тексту:
{"kind":"receipt|bill|other","store":"назва магазину або отримувача; для квитанції — що це й за який місяць","date":"YYYY-MM-DD або null","total":число — СУМА ДО СПЛАТИ (після знижок),"currency":"UAH або інша","categoryId":"id найдоречнішої категорії для всього чека","items":[{"name":"коротка назва товару/послуги ${LANG[ctx.lang] ?? 'українською'}","amount":сума рядка після знижок,"categoryId":"id категорії цього товару"}]}
Якщо на фото не чек — kind "other" і total 0. Не вигадуй позицій, яких не видно; якщо їх не розібрати — порожній items.`
  const r = await ask<Partial<AiReceipt> & { date?: string | null }>(system, 'Ось фото.', [
    { inlineData: { mimeType: 'image/jpeg', data: base64 } },
  ])
  const ids = new Set(ctx.categories.filter((c) => c.kind === 'expense').map((c) => c.id))
  return {
    kind: r.kind === 'bill' || r.kind === 'other' ? r.kind : 'receipt',
    store: (r.store ?? '').toString().trim().slice(0, 80),
    date:
      typeof r.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(r.date)
        ? dayOf(r.date, now)
        : undefined,
    total: Math.abs(num(r.total)),
    currency: (r.currency || 'UAH').toString().toUpperCase(),
    categoryId: r.categoryId && ids.has(r.categoryId) ? r.categoryId : undefined,
    items: (r.items ?? [])
      .map((x) => ({
        name: String(x.name ?? '').slice(0, 60),
        amount: Math.abs(num(x.amount)),
        categoryId: x.categoryId && ids.has(x.categoryId) ? x.categoryId : undefined,
      }))
      .filter((x) => x.amount > 0),
  }
}

/** how many different categories the receipt's items fall into */
export const receiptCategories = (r: AiReceipt) =>
  new Set(r.items.map((x) => x.categoryId ?? r.categoryId ?? '')).size

/**
 * The receipt as operations: one for the whole sum, or one per category (the parts are scaled
 * so that they add up exactly to the total — discounts spread over them).
 */
export function receiptDrafts(r: AiReceipt, split: boolean, ctx: AiContext): QuickDraft[] {
  const base: AiItem = {
    type: 'expense',
    currency: r.currency,
    date: r.date ? format(r.date, 'yyyy-MM-dd') : undefined,
  }
  const groups = new Map<string, { sum: number; names: string[] }>()
  for (const x of r.items) {
    const k = x.categoryId ?? r.categoryId ?? ''
    const g = groups.get(k) ?? { sum: 0, names: [] }
    g.sum += x.amount
    g.names.push(x.name)
    groups.set(k, g)
  }
  if (!split || groups.size < 2) {
    const d = itemToDraft(
      { ...base, amount: r.total, categoryId: r.categoryId, note: r.store },
      ctx,
    )
    return d ? [d] : []
  }
  const sumItems = [...groups.values()].reduce((s, g) => s + g.sum, 0)
  const totalMinor = toMinor(r.total, r.currency)
  const parts = [...groups.entries()].map(([cat, g]) => ({
    cat,
    names: g.names,
    minor: Math.round((g.sum / sumItems) * totalMinor),
  }))
  // rounding: the last part takes the difference
  parts[parts.length - 1]!.minor += totalMinor - parts.reduce((s, p) => s + p.minor, 0)
  const unit = 10 ** decimalsOf(r.currency)
  return parts
    .map((p) =>
      itemToDraft(
        {
          ...base,
          amount: p.minor / unit,
          categoryId: p.cat || undefined,
          note: [r.store, p.names.slice(0, 2).join(', ')].filter(Boolean).join(' · '),
        },
        ctx,
      ),
    )
    .filter((d): d is QuickDraft => !!d)
}
