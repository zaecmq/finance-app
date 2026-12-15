import { startOfDay } from 'date-fns'
import type { FinanceDB } from '../../shared/db/db'
import type { Transaction } from '../../shared/db/types'
import { newId } from '../../shared/lib/id'
import { rateOf, type RatesToUAH } from '../../shared/lib/rates'
import { dueOccurrences, loanState, occurrence } from './calc'
import type { Debt, Loan, Recurring } from './types'

type TxDraft = Omit<Transaction, 'id' | 'createdAt' | 'updatedAt'>

function tx(
  base: Pick<TxDraft, 'type' | 'accountId' | 'amount' | 'currency' | 'date'> & Partial<TxDraft>,
  rates?: RatesToUAH,
): Transaction {
  return {
    tagIds: [],
    note: '',
    source: 'manual',
    fxRate: base.currency === 'UAH' ? undefined : rateOf(base.currency, rates),
    ...base,
  } as Transaction
}

/* ======================= Regular payments ======================= */

const recurringTx = (r: Recurring, date: number, rates?: RatesToUAH) =>
  tx(
    {
      type: r.type,
      accountId: r.accountId,
      amount: r.amount,
      currency: r.currency,
      categoryId: r.categoryId ?? undefined,
      tagIds: r.tagIds,
      note: r.name,
      date,
      recurringId: r.id,
    },
    rates,
  )

/**
 * Creates operations for automatic regular payments whose date has come.
 * Safe to call often: each occurrence is counted in `done`, so nothing is created twice.
 */
export async function runAutoRecurring(db: FinanceDB, now = Date.now(), rates?: RatesToUAH) {
  let created = 0
  await db.transaction('rw', db.recurring, db.transactions, db.accounts, async () => {
    const list = (await db.recurring.toArray()).filter((r) => !r.deletedAt && r.active && r.auto)
    for (const r of list) {
      const acc = await db.accounts.get(r.accountId)
      if (!acc || acc.deletedAt) continue
      const due = dueOccurrences(r, now)
      if (!due.length) continue
      await db.transactions.bulkAdd(due.map((d) => recurringTx(r, d, rates)))
      await db.recurring.update(r.id, { done: r.done + due.length })
      created += due.length
    }
  })
  return created
}

/** "Оплачено": creates the operation for the next occurrence. */
export async function confirmRecurring(
  db: FinanceDB,
  r: Recurring,
  rates?: RatesToUAH,
  now = Date.now(),
) {
  const d = occurrence(r, r.done)
  // paid early → today; overdue → on its day
  const date = d > now ? now : d
  await db.transaction('rw', db.recurring, db.transactions, async () => {
    await db.transactions.add(recurringTx(r, date, rates))
    await db.recurring.update(r.id, { done: r.done + 1 })
  })
}

/** "Пропустити" this time. */
export async function skipRecurring(db: FinanceDB, r: Recurring) {
  await db.recurring.update(r.id, { done: r.done + 1 })
}

/** Move a series so that its next occurrence is on `date` (used when editing the date). */
export function restartAt(date: number): Pick<Recurring, 'startDate' | 'done'> {
  return { startDate: date, done: 0 }
}

/* ======================= Debts ======================= */

/** Operation for money given / received in a debt (not counted as expense or income). */
function debtTx(
  d: Debt,
  dir: 'out' | 'in',
  amount: number,
  date: number,
  accountId: string,
  note: string,
  rates?: RatesToUAH,
) {
  return tx(
    {
      type: dir === 'out' ? 'expense' : 'income',
      accountId,
      amount,
      currency: d.currency,
      date,
      note,
      debtId: d.id,
    },
    rates,
  )
}

export async function saveDebt(
  db: FinanceDB,
  d: Debt,
  opts: { withAccount: string | null; note: string },
  rates?: RatesToUAH,
) {
  await db.transaction('rw', db.debts, db.transactions, async () => {
    const old = await db.debts.get(d.id)
    let txId = old?.txId ?? null
    if (opts.withAccount) {
      // lent → money goes out; borrowed → money comes in
      const t = debtTx(
        d,
        d.direction === 'owed_to_me' ? 'out' : 'in',
        d.amount,
        d.date,
        opts.withAccount,
        opts.note,
        rates,
      )
      if (txId && (await db.transactions.get(txId)))
        await db.transactions.update(txId, { ...t, id: txId })
      else txId = await db.transactions.add(t)
    } else if (txId) {
      await db.transactions.update(txId, { deletedAt: Date.now() })
      txId = null
    }
    await db.debts.put({ ...d, accountId: opts.withAccount, txId })
  })
}

export async function addDebtPayment(
  db: FinanceDB,
  d: Debt,
  p: { amount: number; date: number; accountId: string | null; note: string },
  rates?: RatesToUAH,
) {
  await db.transaction('rw', db.debts, db.transactions, async () => {
    let txId: string | undefined
    if (p.accountId) {
      // my part of a shared expense they paid → when I pay it back, it is my real spending
      const spending = d.direction === 'i_owe' && d.fromSplit
      txId = await db.transactions.add(
        spending
          ? tx(
              {
                type: 'expense',
                accountId: p.accountId,
                amount: p.amount,
                currency: d.currency,
                date: p.date,
                note: p.note,
                categoryId: d.categoryId ?? undefined,
                splitId: d.id,
              },
              rates,
            )
          : // I return → out; they return to me → in
            debtTx(
              d,
              d.direction === 'i_owe' ? 'out' : 'in',
              p.amount,
              p.date,
              p.accountId,
              p.note,
              rates,
            ),
      )
    }
    const payments = [...d.payments, { id: newId(), date: p.date, amount: p.amount, txId }]
    const paid = payments.reduce((s, x) => s + x.amount, 0)
    await db.debts.update(d.id, { payments, closedAt: paid >= d.amount ? p.date : null })
  })
}

export async function removeDebtPayment(db: FinanceDB, d: Debt, paymentId: string) {
  await db.transaction('rw', db.debts, db.transactions, async () => {
    const p = d.payments.find((x) => x.id === paymentId)
    if (p?.txId) await db.transactions.update(p.txId, { deletedAt: Date.now() })
    const payments = d.payments.filter((x) => x.id !== paymentId)
    const paid = payments.reduce((s, x) => s + x.amount, 0)
    await db.debts.update(d.id, { payments, closedAt: paid >= d.amount ? d.closedAt : null })
  })
}

export async function deleteDebt(db: FinanceDB, d: Debt) {
  const ids = [d.txId, ...d.payments.map((p) => p.txId)].filter((x): x is string => !!x)
  await db.transaction('rw', db.debts, db.transactions, async () => {
    const now = Date.now()
    for (const id of ids) await db.transactions.update(id, { deletedAt: now })
    await db.debts.update(d.id, { deletedAt: now })
  })
}

/* ======================= Credits & installments ======================= */

/** "Сплачено": marks payment n as paid and (optionally) creates the expense. */
export async function payLoan(
  db: FinanceDB,
  l: Loan,
  n: number,
  opts: { accountId: string | null; date?: number; note: string },
  rates?: RatesToUAH,
) {
  const row = loanState(l).schedule.find((s) => s.n === n)
  if (!row || l.paid.some((p) => p.n === n)) return
  // paid early → today; overdue → on its day
  const date = opts.date ?? Math.min(row.date, Date.now())
  await db.transaction('rw', db.loans, db.transactions, async () => {
    let txId: string | undefined
    if (opts.accountId) {
      txId = await db.transactions.add(
        tx(
          {
            type: 'expense',
            accountId: opts.accountId,
            amount: row.payment,
            currency: l.currency,
            categoryId: l.categoryId ?? undefined,
            note: opts.note,
            date,
            loanId: l.id,
          },
          rates,
        ),
      )
    }
    const paid = [...l.paid, { n, date, amount: row.payment, txId }]
    const done = paid.length >= loanState({ ...l, paid }).schedule.length
    await db.loans.update(l.id, { paid, closedAt: done ? date : null })
  })
}

export async function unpayLoan(db: FinanceDB, l: Loan, n: number) {
  const p = l.paid.find((x) => x.n === n)
  if (!p) return
  await db.transaction('rw', db.loans, db.transactions, async () => {
    if (p.txId) await db.transactions.update(p.txId, { deletedAt: Date.now() })
    await db.loans.update(l.id, { paid: l.paid.filter((x) => x.n !== n), closedAt: null })
  })
}

export async function deleteLoan(db: FinanceDB, l: Loan) {
  await db.loans.update(l.id, { deletedAt: Date.now() })
}

/** Payments whose date has passed before the loan was added: mark them paid without operations. */
export function pastPaymentsAsPaid(l: Loan, now = Date.now()): Loan['paid'] {
  const today = startOfDay(now).getTime()
  return loanState({ ...l, paid: [] })
    .schedule.filter((s) => s.date < today)
    .map((s) => ({ n: s.n, date: s.date, amount: s.payment }))
}

/* ======================= Shared expenses ======================= */

export const samePerson = (a: string, b: string) =>
  a.trim().toLowerCase() === b.trim().toLowerCase()

/**
 * Keeps the debt of a shared expense I paid in sync with the operation:
 * creates / updates "they owe me <share>", or removes it when the expense is no longer shared.
 * Returns the debt id to store in the operation (splitId).
 */
export async function syncSplitDebt(
  db: FinanceDB,
  t: { splitId?: string; currency: string; date: number; note: string },
  split: { person: string; share: number } | null,
): Promise<string | undefined> {
  const old = t.splitId ? await db.debts.get(t.splitId) : undefined
  if (!split || split.share <= 0) {
    // keep a debt that already has returns, just stop linking it
    if (old && !old.payments.length) await db.debts.update(old.id, { deletedAt: Date.now() })
    return undefined
  }
  const paid = old ? old.payments.reduce((s, p) => s + p.amount, 0) : 0
  const data = {
    direction: 'owed_to_me' as const,
    person: split.person.trim(),
    amount: split.share,
    currency: t.currency,
    date: t.date,
    note: t.note,
    fromSplit: true,
    closedAt: paid >= split.share ? (old?.closedAt ?? Date.now()) : null,
  }
  if (old && !old.deletedAt) {
    await db.debts.update(old.id, data)
    return old.id
  }
  return db.debts.add({ ...data, payments: [], accountId: null, txId: null } as unknown as Debt)
}

/** They paid for both of us: I owe my part; it becomes my expense when I pay it back. */
export async function addTheyPaid(
  db: FinanceDB,
  p: {
    person: string
    myShare: number
    currency: string
    date: number
    note: string
    categoryId?: string
  },
) {
  return db.debts.add({
    direction: 'i_owe',
    person: p.person.trim(),
    amount: p.myShare,
    currency: p.currency,
    date: p.date,
    note: p.note,
    fromSplit: true,
    categoryId: p.categoryId ?? null,
    payments: [],
    accountId: null,
    txId: null,
  } as unknown as Debt)
}

export interface PersonBalance {
  person: string
  currency: string
  /** > 0: they owe me, < 0: I owe them */
  net: number
  debts: Debt[]
}

/** Open debts grouped by person and currency: who owes whom and how much in total. */
export function whoOwesWhom(debts: Debt[]): PersonBalance[] {
  const out: PersonBalance[] = []
  // the oldest debt decides how the name is written
  for (const d of [...debts].sort((x, y) => x.date - y.date)) {
    if (d.deletedAt || d.closedAt) continue
    const left = d.amount - d.payments.reduce((s, p) => s + p.amount, 0)
    if (left <= 0) continue
    let row = out.find((r) => samePerson(r.person, d.person) && r.currency === d.currency)
    if (!row) {
      row = { person: d.person.trim(), currency: d.currency, net: 0, debts: [] }
      out.push(row)
    }
    row.net += d.direction === 'owed_to_me' ? left : -left
    row.debts.push(d)
  }
  return out.sort((a, b) => Math.abs(b.net) - Math.abs(a.net))
}

/** "Розрахувались": closes every open debt with this person (each return through the account, if given). */
export async function settleUp(
  db: FinanceDB,
  row: PersonBalance,
  accountId: string | null,
  rates?: RatesToUAH,
  now = Date.now(),
) {
  for (const d of row.debts) {
    const fresh = await db.debts.get(d.id)
    if (!fresh || fresh.closedAt) continue
    const left = fresh.amount - fresh.payments.reduce((s, p) => s + p.amount, 0)
    if (left > 0)
      await addDebtPayment(
        db,
        fresh,
        { amount: left, date: now, accountId, note: fresh.person },
        rates,
      )
  }
}
