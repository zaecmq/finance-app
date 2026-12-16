import { format } from 'date-fns'
import { db } from '../../shared/db/db'
import { getSetting } from '../../shared/db/settings'
import { periodContaining } from '../../shared/lib/period'
import { convert, type RatesToUAH } from '../../shared/lib/rates'
import { countsInStats, statAmount } from '../../shared/lib/tx'
import { computeBalances } from '../accounts/balances'
import { upcoming } from '../payments/calc'

/**
 * A short text with the user's money for the assistant — only when "the assistant sees my sums"
 * is on. Totals only: balances, this month by category, last month, upcoming payments, debts, goals.
 * No single transactions, notes or bank details.
 */
const uah = (minor: number) =>
  `${(minor / 100).toLocaleString('uk-UA', { maximumFractionDigits: 0 })} ₴`

export async function financeSummary(
  rates: RatesToUAH | undefined,
  now = Date.now(),
): Promise<string> {
  const [accounts, txs, categories, recurring, loans, debts, goals, startDay] = await Promise.all([
    db.accounts.filter((a) => !a.deletedAt && !a.archived).toArray(),
    db.transactions.filter((t) => !t.deletedAt).toArray(),
    db.categories.toArray(),
    db.recurring.toArray(),
    db.loans.toArray(),
    db.debts.toArray(),
    db.goals.filter((g) => !g.deletedAt).toArray(),
    getSetting('period.startDay'),
  ])
  const toUah = (v: number, cur: string) => convert(v, cur, 'UAH', rates) ?? (cur === 'UAH' ? v : 0)
  const balances = computeBalances(accounts, txs)
  const lines: string[] = []

  lines.push(`Сьогодні ${format(now, 'dd.MM.yyyy')}.`)
  let total = 0
  const accLines = accounts.map((a) => {
    const b = balances.get(a.id) ?? 0
    if (a.includeInTotal) total += toUah(b, a.currency)
    const own = a.currency === 'UAH' ? '' : ` (${(b / 100).toFixed(2)} ${a.currency})`
    return `- ${a.name}: ${uah(toUah(b, a.currency))}${own}`
  })
  lines.push(`Загальний баланс: ${uah(total)}. Рахунки:`, ...accLines)

  const catName = new Map(categories.map((c) => [c.id, c.name]))
  const sumPeriod = (from: number, to: number) => {
    const byCat = new Map<string, number>()
    let spent = 0
    let income = 0
    for (const t of txs) {
      if (t.date < from || t.date >= to || !countsInStats(t)) continue
      const v = toUah(statAmount(t), t.currency)
      if (t.type === 'expense') {
        spent += v
        const n = catName.get(t.categoryId ?? '') ?? 'Інше'
        byCat.set(n, (byCat.get(n) ?? 0) + v)
      } else if (t.type === 'income') income += v
    }
    return { spent, income, byCat }
  }
  const cur = periodContaining(new Date(now), startDay)
  const prevStart = periodContaining(new Date(cur.start.getTime() - 86_400_000), startDay).start
  const m = sumPeriod(cur.start.getTime(), cur.end.getTime())
  const p = sumPeriod(prevStart.getTime(), cur.start.getTime())
  const top = [...m.byCat.entries()].sort((a, b) => b[1] - a[1]).slice(0, 10)
  lines.push(
    `Цей місяць (з ${format(cur.start, 'dd.MM')}): витрати ${uah(m.spent)}, доходи ${uah(m.income)}.`,
    `По категоріях: ${top.map(([n, v]) => `${n} ${uah(v)}`).join('; ') || 'ще нічого'}.`,
    `Минулий місяць: витрати ${uah(p.spent)}, доходи ${uah(p.income)}.`,
  )

  const next = upcoming({ recurring, loans, debts }, now, 14)
  if (next.length)
    lines.push(
      `Найближчі 14 днів: ${next
        .slice(0, 8)
        .map(
          (u) =>
            `${format(u.date, 'dd.MM')} ${uah(toUah(u.amount, u.currency))}${format(u.date, 'yyyyMMdd') < format(now, 'yyyyMMdd') ? ' (прострочено)' : ''}`,
        )
        .join(', ')}.`,
    )
  const owe = debts.filter((d) => !d.deletedAt && !d.closedAt)
  if (owe.length)
    lines.push(
      `Борги: ${owe
        .map(
          (d) =>
            `${d.direction === 'i_owe' ? 'я винен' : 'мені винні'} ${d.person} ${uah(toUah(d.amount, d.currency))}`,
        )
        .join('; ')}.`,
    )
  if (goals.length)
    lines.push(
      `Цілі: ${goals.map((g) => (g.kind === 'emergency' ? `${g.name} — ${g.months ?? 3} міс. витрат` : `${g.name} — ціль ${uah(toUah(g.target, g.currency))}`)).join('; ')}.`,
    )
  return lines.join('\n')
}
