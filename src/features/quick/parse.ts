import { subDays } from 'date-fns'
import type { Account, Category, TransactionType } from '../../shared/db/types'
import { decimalsOf } from '../../shared/lib/money'
import { convert, type RatesToUAH } from '../../shared/lib/rates'
import {
  ACCOUNT_ALIASES,
  CATEGORY_WORDS,
  CURRENCY_WORDS,
  DAY_WORDS,
  INCOME_WORDS,
  TRANSFER_WORDS,
  WITHDRAW_WORDS,
} from './keywords'

/**
 * Quick text input: "кава 60", "таксі 150 моно", "зп 25 000", "+500 кешбек",
 * "50$ готівка обмін", "зняв 1000 моно", "продукти 640 вчора".
 * Pure rules, no AI. Learned words (from the user's corrections) win over built-in ones.
 */

export interface QuickContext {
  accounts: Pick<Account, 'id' | 'name' | 'currency' | 'type' | 'bank' | 'archived'>[]
  categories: Pick<Category, 'id' | 'name' | 'builtinKey' | 'kind' | 'parentId'>[]
  /** normalized word → category id */
  learned: Record<string, string>
  defaultAccountId?: string | null
  rates?: RatesToUAH
  now?: number
}

export interface QuickDraft {
  /** the line it came from */
  text: string
  type: TransactionType
  accountId?: string
  toAccountId?: string
  /** minor units of the account currency */
  amount: number
  /** received amount for a transfer between currencies (minor units of the target account) */
  toAmount?: number
  currency: string
  categoryId?: string
  note: string
  date: number
  /** words that can be learned for the category (normalized) */
  words: string[]
  /** what was typed in another currency and converted ("3 $") */
  converted?: { amount: number; currency: string }
  /** "кава 60 кешбек 3": cashback on this expense (minor units of the account currency) */
  cashback?: number
}

/** words that may stand before "кешбек" ("і ще кешбек 3", "плюс кешбек 3") */
const CB_FILLER = new Set([
  'і',
  'й',
  'та',
  'ще',
  'плюс',
  'а',
  'з',
  'із',
  'и',
  'еще',
  'ещё',
  'and',
  'plus',
])
const CB_WORDS = CATEGORY_WORDS.cashback ?? []
const isCashbackWord = (w: string) => CB_WORDS.some((s) => stemMatch(w, s, 4))

/** a line that is only "(ще) кешбек 3 (грн)" — belongs to the expense before it */
export function cashbackOnly(line: string): { value: number; cur?: string } | null {
  const toks = splitTokens(line.trim())
  let i = 0
  while (i < toks.length && CB_FILLER.has(clean(toks[i]!))) i++
  if (i >= toks.length || !isCashbackWord(clean(toks[i]!))) return null
  i++
  if (toks[i] && ['на', 'в', 'у'].includes(clean(toks[i]!))) i++
  const n = toks[i] ? readNumber(toks[i]!) : null
  if (!n || n.sign || n.value <= 0) return null
  i++
  let cur = n.cur
  if (toks[i] && !cur) {
    const c = currencyOf(toks[i]!)
    if (c) {
      cur = c
      i++
    }
  }
  return i === toks.length ? { value: n.value, cur } : null
}

export const normalize = (s: string) =>
  s.toLowerCase().replace(/ё/g, 'е').replace(/[’`ʼ]/g, "'").trim()

const clean = (w: string) => normalize(w).replace(/^[^\p{L}\p{N}$€₴£+-]+|[^\p{L}\p{N}$€₴£]+$/gu, '')

/** stem matching: short stems must be equal, longer ones may be a prefix */
const stemMatch = (word: string, stem: string, minPrefix = 3) =>
  word === stem || (stem.length >= minPrefix && word.startsWith(stem))

function currencyOf(word: string): string | null {
  const w = clean(word)
  if (!w) return null
  for (const [code, list] of Object.entries(CURRENCY_WORDS)) {
    if (list.some((s) => stemMatch(w, s, 4))) return code
  }
  return null
}

/** Two forms of one word: long common beginning (кава/кави, барбер/барбера). */
export function sameWord(a: string, b: string): boolean {
  if (a.length < 4 || b.length < 4) return false
  let i = 0
  while (i < a.length && i < b.length && a[i] === b[i]) i++
  return i >= Math.max(3, Math.min(a.length, b.length) - 2)
}

/** Words of a short note that can be learned for its category ("Барбер" → ["барбер"]). */
export function noteWords(note: string): string[] {
  const words = note
    .split(/\s+/)
    .map(clean)
    .filter((w) => w.length >= 3 && !/^\d/.test(w))
  return words.length > 0 && words.length <= 3 ? words : []
}

const NUM = /^([+-])?([$€₴£])?(\d+(?:[.,]\d+)?)(к|k|тис|тыс)?([$€₴£]|[a-zа-яіїєґ.]+)?$/iu

interface Token {
  raw: string
  word: string
  used: boolean
}

/** "1к" → 1000, "1,5k" → 1500, "25 000" joined before */
function readNumber(tok: string): { value: number; sign?: string; cur?: string } | null {
  const m = NUM.exec(tok.replace(/\s/g, ''))
  if (!m) return null
  const [, sign, preCur, digits, thousands, postCur] = m
  let value = Number(digits!.replace(',', '.'))
  if (!Number.isFinite(value)) return null
  if (thousands) value *= 1000
  let cur: string | undefined
  if (preCur) cur = currencyOf(preCur) ?? undefined
  if (postCur) {
    const c = currencyOf(postCur)
    if (!c) return null // "60грн" ok, "60шт" — not an amount
    cur = c
  }
  return { value, sign, cur }
}

function splitTokens(line: string): string[] {
  const parts = line.split(/\s+/).filter(Boolean)
  // join "25 000" / "1 234 567,50" into one number
  const out: string[] = []
  for (const p of parts) {
    const prev = out[out.length - 1]
    if (prev && /^[+-]?[$€₴]?\d{1,3}$/.test(prev) && /^\d{3}([.,]\d+)?([$€₴]|грн)?$/.test(p)) {
      out[out.length - 1] = prev + p
    } else out.push(p)
  }
  return out
}

const toMinor = (value: number, currency: string) => Math.round(value * 10 ** decimalsOf(currency))

function findAccounts(tokens: Token[], ctx: QuickContext, wantCurrency?: string) {
  const active = ctx.accounts.filter((a) => !a.archived)
  const found: QuickContext['accounts'][number][] = []
  for (const tok of tokens) {
    if (tok.used || !tok.word) continue
    const w = tok.word
    // by name: any word of the account name (3+ letters) that the token starts with
    const nameHits = active.filter((a) =>
      normalize(a.name)
        .split(/[\s,.()/-]+/)
        .some(
          (part) =>
            part.length >= 3 &&
            (w === part ||
              (w.length >= 4 && part.startsWith(w)) ||
              (part.length >= 4 && w.startsWith(part))),
        ),
    )
    const alias = ACCOUNT_ALIASES.find((al) => al.match.some((s) => stemMatch(w, s, 4)))
    const pool = alias
      ? active.filter(
          (a) => (alias.bank && a.bank === alias.bank) || (alias.type && a.type === alias.type),
        )
      : []
    const candidates = [...nameHits, ...pool]
    const hit =
      (wantCurrency && candidates.find((a) => a.currency === wantCurrency)) ||
      nameHits[0] ||
      pool.find((a) => a.currency === 'UAH' && a.type !== 'bank_jar') ||
      pool[0]
    if (hit && !found.some((f) => f.id === hit!.id)) {
      found.push(hit)
      tok.used = true
    }
  }
  return found
}

function findCategory(
  tokens: Token[],
  text: string,
  ctx: QuickContext,
  prefer?: 'income' | 'expense',
) {
  const cats = ctx.categories
  const byId = new Map(cats.map((c) => [c.id, c]))
  const words = tokens.filter((t) => !t.used && t.word && !/^\d/.test(t.word))
  // 1. learned words: exact, then another form of the same word ("барбера" ~ "барбер")
  const learnedKeys = Object.keys(ctx.learned)
  for (const t of words) {
    const id =
      ctx.learned[t.word] ?? ctx.learned[learnedKeys.find((k) => sameWord(k, t.word)) ?? '']
    const c = id ? byId.get(id) : undefined
    if (c && (!prefer || c.kind === prefer)) return c
  }
  // 2. user category names (incl. sub-categories), e.g. "спортзал" → "Спортзал"
  for (const t of words) {
    const c = cats.find((c) => {
      const n = normalize(c.name)
      if (!n) return false
      if (n === t.word) return true
      const head = n.split(/\s+/)[0]!
      return (
        head.length >= 4 &&
        t.word.length >= 4 &&
        (t.word.startsWith(head.slice(0, Math.max(4, head.length - 2))) || head.startsWith(t.word))
      )
    })
    if (c && (!prefer || c.kind === prefer)) return c
  }
  // 3. built-in dictionary (multi-word phrases first)
  const byKey = new Map(cats.filter((c) => c.builtinKey).map((c) => [c.builtinKey!, c]))
  const entries = Object.entries(CATEGORY_WORDS).filter(([key]) => {
    const c = byKey.get(key)
    return c && (!prefer || c.kind === prefer)
  })
  for (const [key, stems] of entries) {
    if (stems.some((s) => s.includes(' ') && text.includes(s))) return byKey.get(key)
  }
  // per word, the longest matching stem wins ("барбер" → beauty, not "бар" → café)
  for (const t of words) {
    let best: { key: string; len: number } | null = null
    for (const [key, stems] of entries) {
      for (const st of stems) {
        if (st.includes(' ') || !stemMatch(t.word, st)) continue
        if (!best || st.length > best.len) best = { key, len: st.length }
      }
    }
    if (best) return byKey.get(best.key)
  }
  return undefined
}

/** Parses one line. Returns null when there is no amount. */
export function parseQuickLine(line: string, ctx: QuickContext): QuickDraft | null {
  const text = normalize(line)
  if (!text) return null
  const tokens: Token[] = splitTokens(line).map((raw) => ({ raw, word: clean(raw), used: false }))

  // "… кешбек 3": cashback on the expense, when the line also has the main amount
  let cbValue: number | null = null
  let cbCur: string | undefined
  const cbIdx = tokens.findIndex((t) => isCashbackWord(t.word))
  if (cbIdx >= 0) {
    let j = cbIdx + 1
    if (tokens[j] && ['на', 'в', 'у'].includes(tokens[j]!.word)) j++
    const n = tokens[j] ? readNumber(tokens[j]!.raw) : null
    const other = tokens.some((t, k) => k !== j && k !== cbIdx && !!readNumber(t.raw))
    if (n && !n.sign && n.value > 0 && other) {
      cbValue = n.value
      cbCur = n.cur
      for (let k = cbIdx; k <= j; k++) tokens[k]!.used = true
      const after = tokens[j + 1]
      const c = !cbCur && after ? currencyOf(after.raw) : null
      if (c) {
        cbCur = c
        after!.used = true
      }
      for (let k = cbIdx - 1; k >= 0 && CB_FILLER.has(tokens[k]!.word); k--) tokens[k]!.used = true
    }
  }

  // amount (first number) + its currency
  let value: number | null = null
  let sign: string | undefined
  let currency: string | undefined
  for (let i = 0; i < tokens.length; i++) {
    if (tokens[i]!.used) continue
    const n = readNumber(tokens[i]!.raw)
    if (!n) continue
    value = n.value
    sign = n.sign
    currency = n.cur
    tokens[i]!.used = true
    // currency as the next / previous word: "60 грн", "$ 50"
    if (!currency) {
      for (const j of [i + 1, i - 1]) {
        const tk = tokens[j]
        const c = tk && !tk.used ? currencyOf(tk.raw) : null
        if (c) {
          currency = c
          tk!.used = true
          break
        }
      }
    }
    break
  }
  if (value === null || value <= 0) return null
  // a lone "+" / "-" before the number
  const signTok = tokens.find((t) => !t.used && (t.raw === '+' || t.raw === '-'))
  if (signTok) {
    sign ??= signTok.raw
    signTok.used = true
  }

  // date words
  const now = ctx.now ?? Date.now()
  let date = now
  for (const t of tokens) {
    if (!t.used && t.word in DAY_WORDS) {
      date = subDays(now, DAY_WORDS[t.word]!).getTime()
      t.used = true
    }
  }

  const has = (list: string[]) =>
    list.some((s) =>
      s.includes(' ') ? text.includes(s) : tokens.some((t) => !t.used && stemMatch(t.word, s, 4)),
    )
  const markUsed = (list: string[]) =>
    tokens.forEach((t) => {
      if (!t.used && list.some((s) => !s.includes(' ') && stemMatch(t.word, s, 4))) t.used = true
    })

  const withdraw = has(WITHDRAW_WORDS)
  const transferWord = withdraw || has(TRANSFER_WORDS)
  if (transferWord) {
    markUsed(WITHDRAW_WORDS)
    markUsed(TRANSFER_WORDS)
  }
  const accounts = findAccounts(tokens, ctx, currency)
  const active = ctx.accounts.filter((a) => !a.archived)
  const fallback =
    active.find((a) => a.id === ctx.defaultAccountId) ??
    active.find((a) => a.type !== 'cash' && a.currency === 'UAH') ??
    active[0]

  let type: TransactionType
  let from: QuickContext['accounts'][number] | undefined = accounts[0]
  let to: QuickContext['accounts'][number] | undefined
  const isTransfer = accounts.length >= 2 || transferWord

  if (isTransfer) {
    type = 'transfer'
    if (accounts.length >= 2) {
      from = accounts[0]
      to = accounts[1]
    } else if (withdraw) {
      from = accounts[0] ?? fallback
      to =
        active.find(
          (a) => a.type === 'cash' && a.currency === from?.currency && a.id !== from?.id,
        ) ?? active.find((a) => a.type === 'cash' && a.id !== from?.id)
    } else {
      // "50$ готівка обмін": the named account receives, money leaves the default one
      to = accounts[0]
      from =
        (to && currency && to.currency === currency
          ? (active.find(
              (a) => a.id !== to!.id && a.currency !== currency && a.id === fallback?.id,
            ) ?? active.find((a) => a.id !== to!.id && a.currency === 'UAH' && a.type !== 'cash'))
          : undefined) ?? (fallback?.id !== to?.id ? fallback : active.find((a) => a.id !== to?.id))
    }
  } else {
    const prefer =
      sign === '+' || has(INCOME_WORDS) ? 'income' : sign === '-' ? 'expense' : undefined
    if (prefer === 'income') markUsed(INCOME_WORDS)
    const cat = findCategory(tokens, text, ctx, prefer)
    type = prefer ?? cat?.kind ?? 'expense'
    if (!from) {
      // no account named: an account in the typed currency, else the default one
      from =
        (currency && fallback?.currency !== currency
          ? active.find((a) => a.currency === currency && a.type !== 'cash')
          : undefined) ?? fallback
    }
    const draft = finish(type, from, undefined)
    if (draft) draft.categoryId = cat?.id
    return draft
  }
  return finish(type, from, to)

  function finish(
    tp: TransactionType,
    acc: QuickContext['accounts'][number] | undefined,
    dest: QuickContext['accounts'][number] | undefined,
  ): QuickDraft {
    const accCur = acc?.currency ?? currency ?? 'UAH'
    const typed = currency ?? accCur
    let amount = toMinor(value!, typed)
    let toAmount: number | undefined
    let converted: QuickDraft['converted']
    if (tp === 'transfer' && dest && dest.currency !== accCur) {
      if (typed === dest.currency) {
        toAmount = amount
        amount = convert(toAmount, typed, accCur, ctx.rates) ?? 0
      } else {
        if (typed !== accCur) amount = convert(amount, typed, accCur, ctx.rates) ?? 0
        toAmount = convert(amount, accCur, dest.currency, ctx.rates) ?? undefined
      }
    } else if (typed !== accCur) {
      converted = { amount, currency: typed }
      amount = convert(amount, typed, accCur, ctx.rates) ?? 0
    }
    let cashback: number | undefined
    if (tp === 'expense' && cbValue) {
      const cbTyped = cbCur ?? typed
      cashback = toMinor(cbValue, cbTyped)
      if (cbTyped !== accCur) cashback = convert(cashback, cbTyped, accCur, ctx.rates) ?? undefined
    }
    const leftover = tokens.filter((t) => !t.used).map((t) => t.raw)
    const note = leftover.join(' ').replace(/^\p{Ll}/u, (c) => c.toUpperCase())
    return {
      text: line.trim(),
      type: tp,
      accountId: acc?.id,
      toAccountId: dest?.id,
      amount,
      toAmount,
      currency: accCur,
      note,
      date,
      words: tokens
        .filter((t) => !t.used && t.word.length >= 2 && !/^\d/.test(t.word))
        .map((t) => t.word),
      converted,
      ...(cashback ? { cashback } : {}),
    }
  }
}

/** Several entries: one per line or separated by ";". */
export function parseQuick(text: string, ctx: QuickContext): (QuickDraft | null)[] {
  const out: (QuickDraft | null)[] = []
  for (const l of text
    .split(/[\n;]+/)
    .map((x) => x.trim())
    .filter(Boolean)) {
    // "кава 60; кешбек 3" / spoken "кава 60 і ще кешбек 3" → cashback of that coffee
    const prev = out[out.length - 1]
    const cb = prev?.type === 'expense' ? cashbackOnly(l) : null
    if (prev && cb) {
      const typed = cb.cur ?? prev.currency
      let minor = toMinor(cb.value, typed)
      if (typed !== prev.currency) minor = convert(minor, typed, prev.currency, ctx.rates) ?? 0
      if (minor > 0) {
        prev.cashback = (prev.cashback ?? 0) + minor
        prev.text = `${prev.text}; ${l}`
        continue
      }
    }
    out.push(parseQuickLine(l, ctx))
  }
  return out
}

/** Remember the user's choice: these words now mean this category. */
export function learnWords(
  learned: Record<string, string>,
  words: string[],
  categoryId: string | undefined,
): Record<string, string> {
  if (!categoryId || words.length === 0) return learned
  const next = { ...learned }
  for (const w of words.slice(0, 4)) {
    delete next[w]
    next[w] = categoryId
  }
  // keep the dictionary small: drop the oldest entries
  const keys = Object.keys(next)
  if (keys.length > 600) for (const k of keys.slice(0, keys.length - 600)) delete next[k]
  return next
}
