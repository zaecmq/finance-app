import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useRef, useState } from 'react'
import { db } from '../../shared/db/db'
import { convert, type RatesToUAH } from '../../shared/lib/rates'
import { usePrefs } from '../../shared/prefs/store'
import { useHare } from './store'

/** a manual expense at least this big (in UAH) surprises the character */
const BIG_EXPENSE = 2000_00

/**
 * Reactions to what happens while Home is open (new income, a big expense, sums shown
 * again). The chibi on Home plays them; no AI needed. (Until 19.12 a hare face next to the
 * balance did this; now the chibi is the only character.)
 */
export function useEventReactions(rates: RatesToUAH | undefined) {
  const react = useHare((s) => s.react)
  const hideAmounts = usePrefs((s) => s.hideAmounts)
  const [mountedAt] = useState(() => Date.now())
  const seen = useRef<string | null>(null)

  // the newest operation — react when the user adds one while Home is open
  const latest = useLiveQuery(() => db.transactions.orderBy('updatedAt').last(), [])
  useEffect(() => {
    if (!latest || latest.id === seen.current) return
    seen.current = latest.id
    // only brand-new operations added while Home is open (not edits or bank imports)
    if (latest.createdAt < mountedAt || latest.deletedAt) return
    if (latest.source === 'monobank') return
    const uah = convert(latest.amount, latest.currency, 'UAH', rates) ?? latest.amount
    if (latest.type === 'income') react('celebrate', 3600)
    else if (latest.type === 'expense' && uah >= BIG_EXPENSE) react('surprised', 3200)
    else if (latest.type === 'expense') react('happy', 2400)
  }, [latest, rates, react, mountedAt])

  // showing the hidden sums again makes it happy (hiding them: it covers its eyes by itself)
  const first = useRef(true)
  useEffect(() => {
    if (first.current) {
      first.current = false
      return
    }
    if (!hideAmounts) react('happy', 1800)
  }, [hideAmounts, react])
}
