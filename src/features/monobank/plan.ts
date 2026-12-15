import type { Account, Category, Transaction } from '../../shared/db/types'
import { rateOf, type RatesToUAH } from '../../shared/lib/rates'
import { currencyOf, type MonoStatementItem } from './api'
import { expenseKeyForMcc, incomeKeyFor, isCashWithdrawal, ruleKey } from './mcc'

/**
 * Turns bank statement items into app operations (pure logic, no database):
 * - skips what was already imported (externalId);
 * - joins the two halves of a transfer between my own linked cards / jars into one transfer;
 * - an ATM withdrawal becomes a transfer to the cash account (when there is exactly one);
 * - an operation I already entered by hand (same account, type, amount, day) is not added twice —
 *   the manual one is marked as matched instead;
 * - category: my learned rule for this description → by MCC → "other".
 */
export type TxDraft = Omit<Transaction, 'id' | 'createdAt' | 'updatedAt'>

export interface PlanContext {
  /** bank account / jar id → app account id */
  accountFor: Record<string, string>
  accounts: Account[]
  categories: Category[]
  rules: Record<string, string>
  /** operations already in the app (not deleted), at least the last few days around the items */
  existing: Transaction[]
  rates?: RatesToUAH
}

export interface PlanResult {
  add: TxDraft[]
  update: { id: string; patch: Partial<Transaction> }[]
  /** operations entered by hand that matched a bank one */
  matchedManual: number
  /** pairs joined into one transfer */
  transfers: number
}

interface Item extends MonoStatementItem {
  accountId: string
}

export const extId = (bankId: string) => `mono:${bankId}`
export const PAIR_WINDOW_S = 180

const dayKey = (ms: number) => {
  const d = new Date(ms)
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`
}

export function knownIds(txs: Transaction[]): Set<string> {
  const ids = new Set<string>()
  for (const t of txs) if (t.externalId) for (const p of t.externalId.split('|')) ids.add(p)
  return ids
}

export function planImport(
  batches: { monoId: string; items: MonoStatementItem[] }[],
  ctx: PlanContext,
): PlanResult {
  const result: PlanResult = { add: [], update: [], matchedManual: 0, transfers: 0 }
  const seen = knownIds(ctx.existing)
  const accById = new Map(ctx.accounts.map((a) => [a.id, a]))
  const catByKey = new Map(
    ctx.categories.filter((c) => c.builtinKey && !c.deletedAt).map((c) => [c.builtinKey!, c]),
  )
  const catById = new Map(ctx.categories.filter((c) => !c.deletedAt).map((c) => [c.id, c]))
  const fx = (currency: string) => (currency === 'UAH' ? undefined : rateOf(currency, ctx.rates))

  // 1. new items only, oldest first
  const items: Item[] = []
  for (const b of batches) {
    const accountId = ctx.accountFor[b.monoId]
    if (!accountId || !accById.has(accountId)) continue
    for (const it of b.items) {
      if (seen.has(extId(it.id))) continue
      seen.add(extId(it.id))
      items.push({ ...it, accountId })
    }
  }
  items.sort((a, b) => a.time - b.time)

  const linkedAccounts = new Set(Object.values(ctx.accountFor))
  const currencyNum = (accountId: string) => accById.get(accountId)?.currency
  const sameMoney = (out: Item | Transaction, inn: Item | Transaction) => {
    const outAmt = 'time' in out ? Math.abs(out.amount) : out.amount
    const inAmt = 'time' in inn ? Math.abs(inn.amount) : inn.amount
    if (currencyNum(out.accountId) === currencyNum(inn.accountId)) return outAmt === inAmt
    // cross-currency: the bank reports the other side in operationAmount
    if ('time' in out && currencyOf(out.currencyCode) === currencyNum(inn.accountId))
      return Math.abs(out.operationAmount) === inAmt
    if ('time' in inn && currencyOf(inn.currencyCode) === currencyNum(out.accountId))
      return Math.abs(inn.operationAmount) === outAmt
    return false
  }
  const transferDraft = (
    out: Item,
    inAccount: string,
    inAmount: number,
    ids: string,
    note: string,
  ): TxDraft => {
    const from = accById.get(out.accountId)!
    const to = accById.get(inAccount)!
    return {
      type: 'transfer',
      accountId: out.accountId,
      toAccountId: inAccount,
      amount: Math.abs(out.amount),
      currency: from.currency,
      toAmount: to.currency !== from.currency ? inAmount : undefined,
      fxRate: fx(from.currency),
      tagIds: [],
      note,
      date: out.time * 1000,
      source: 'monobank',
      externalId: ids,
    }
  }

  // 2. transfers between my own linked cards / jars
  const used = new Set<string>()
  for (const out of items) {
    if (out.amount >= 0 || used.has(out.id)) continue
    const inn = items.find(
      (x) =>
        !used.has(x.id) &&
        x.amount > 0 &&
        x.accountId !== out.accountId &&
        Math.abs(x.time - out.time) <= PAIR_WINDOW_S &&
        sameMoney(out, x),
    )
    if (!inn) continue
    used.add(out.id).add(inn.id)
    result.transfers++
    result.add.push(
      transferDraft(
        out,
        inn.accountId,
        inn.amount,
        `${extId(out.id)}|${extId(inn.id)}`,
        out.description,
      ),
    )
  }
  // the other half may already be in the app from an earlier sync
  const singles = ctx.existing.filter(
    (t) =>
      !t.deletedAt &&
      t.source === 'monobank' &&
      t.type !== 'transfer' &&
      t.externalId &&
      !t.externalId.includes('|') &&
      linkedAccounts.has(t.accountId),
  )
  const claimed = new Set<string>()
  for (const it of items) {
    if (used.has(it.id)) continue
    const wantType = it.amount < 0 ? 'income' : 'expense'
    const other = singles.find(
      (t) =>
        !claimed.has(t.id) &&
        t.type === wantType &&
        t.accountId !== it.accountId &&
        Math.abs(t.date / 1000 - it.time) <= PAIR_WINDOW_S &&
        (it.amount < 0 ? sameMoney(it, t) : sameMoney(t, it)),
    )
    if (!other) continue
    used.add(it.id)
    claimed.add(other.id)
    result.transfers++
    if (it.amount < 0) {
      const d = transferDraft(
        it,
        other.accountId,
        other.amount,
        `${extId(it.id)}|${other.externalId}`,
        it.description,
      )
      result.update.push({
        id: other.id,
        patch: { ...d, categoryId: undefined, cashback: undefined },
      })
    } else {
      const from = accById.get(other.accountId)!
      const to = accById.get(it.accountId)!
      result.update.push({
        id: other.id,
        patch: {
          type: 'transfer',
          toAccountId: it.accountId,
          toAmount: to.currency !== from.currency ? it.amount : undefined,
          categoryId: undefined,
          cashback: undefined,
          externalId: `${other.externalId}|${extId(it.id)}`,
        },
      })
    }
  }

  // 3. everything else: one operation each
  const cash = (currency: string) => {
    const list = ctx.accounts.filter(
      (a) => a.type === 'cash' && a.currency === currency && !a.archived && !a.deletedAt,
    )
    return list.length === 1 ? list[0] : undefined
  }
  const manual = ctx.existing.filter(
    (t) => !t.deletedAt && t.source !== 'monobank' && !t.externalId,
  )
  const takenManual = new Set<string>()
  const findManual = (pred: (t: Transaction) => boolean) => {
    const m = manual.find((t) => !takenManual.has(t.id) && pred(t))
    if (m) takenManual.add(m.id)
    return m
  }

  for (const it of items) {
    if (used.has(it.id)) continue
    const acc = accById.get(it.accountId)!
    const amount = Math.abs(it.amount)
    const date = it.time * 1000
    const id = extId(it.id)
    const note = it.comment ? `${it.description} — ${it.comment}` : it.description

    // ATM → transfer to the cash wallet
    const wallet = it.amount < 0 && isCashWithdrawal(it.mcc) ? cash(acc.currency) : undefined
    if (wallet) {
      const m = findManual(
        (t) =>
          t.type === 'transfer' &&
          t.accountId === it.accountId &&
          t.toAccountId === wallet.id &&
          t.amount === amount &&
          dayKey(t.date) === dayKey(date),
      )
      if (m) {
        result.matchedManual++
        result.update.push({ id: m.id, patch: { externalId: id } })
        continue
      }
      result.add.push({
        type: 'transfer',
        accountId: it.accountId,
        toAccountId: wallet.id,
        amount,
        currency: acc.currency,
        fxRate: fx(acc.currency),
        tagIds: [],
        note,
        date,
        source: 'monobank',
        externalId: id,
      })
      continue
    }

    const type = it.amount < 0 ? 'expense' : 'income'
    // already entered by hand? (a manual transfer out of this card counts too)
    const m = findManual(
      (t) =>
        t.accountId === it.accountId &&
        t.amount === amount &&
        dayKey(t.date) === dayKey(date) &&
        (t.type === type || (type === 'expense' && t.type === 'transfer')),
    )
    if (m) {
      result.matchedManual++
      result.update.push({ id: m.id, patch: { externalId: id } })
      continue
    }

    const learned = ctx.rules[ruleKey(it.description)]
    const learnedCat = learned ? catById.get(learned) : undefined
    const key =
      type === 'expense' ? (expenseKeyForMcc(it.mcc) ?? 'other') : incomeKeyFor(it.description)
    const category =
      learnedCat && learnedCat.kind === type
        ? learnedCat
        : (catByKey.get(key) ?? catByKey.get(type === 'expense' ? 'other' : 'other_income'))

    result.add.push({
      type,
      accountId: it.accountId,
      amount,
      currency: acc.currency,
      fxRate: fx(acc.currency),
      categoryId: category?.id,
      tagIds: [],
      note,
      date,
      source: 'monobank',
      externalId: id,
      cashback:
        type === 'expense' && it.cashbackAmount && it.cashbackAmount > 0
          ? it.cashbackAmount
          : undefined,
    })
  }
  return result
}

/** The starting balance that makes the app show exactly what the bank shows. */
export function alignedInitial(accountId: string, bankBalance: number, txs: Transaction[]): number {
  let effect = 0
  for (const t of txs) {
    if (t.deletedAt) continue
    if (t.type === 'income' && t.accountId === accountId) effect += t.amount
    else if (t.type === 'expense' && t.accountId === accountId) effect -= t.amount
    else if (t.type === 'transfer') {
      if (t.accountId === accountId) effect -= t.amount
      if (t.toAccountId === accountId) effect += t.toAmount ?? t.amount
    }
  }
  return bankBalance - effect
}
