import { useLiveQuery } from 'dexie-react-hooks'
import { motion } from 'motion/react'
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { db } from '../../shared/db/db'
import { haptic } from '../../shared/lib/haptic'
import { convert, type RatesToUAH } from '../../shared/lib/rates'
import { usePrefs } from '../../shared/prefs/store'
import { useAssistant } from '../assistant/AssistantSheet'
import { PixelHare } from './PixelHare'
import { useHare, type Reaction } from './store'

/** a manual expense at least this big (in UAH) surprises the hare */
const BIG_EXPENSE = 2000_00

/**
 * The hare on Home: reacts to what happens (new income, a big expense, hidden sums, night)
 * and opens the assistant on tap. No AI needed for these reactions. Can be hidden in
 * Settings → Appearance; the event reactions keep running for the chibi.
 */
export function HomeHare({ rates }: { rates: RatesToUAH | undefined }) {
  const { t } = useTranslation()
  const { reaction, tick, react } = useHare()
  const hideAmounts = usePrefs((s) => s.hideAmounts)
  const chibiOn = usePrefs((s) => s.chibi)
  const visible = usePrefs((s) => s.homeHare && s.assistant)
  const showAssistant = useAssistant((s) => s.show)
  const [mountedAt] = useState(() => Date.now())
  const [night] = useState(() => new Date().getHours() < 6)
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

  // hiding the sums makes the hare cover its eyes
  const first = useRef(true)
  useEffect(() => {
    if (first.current) {
      first.current = false
      return
    }
    if (!hideAmounts) react('happy', 1800)
  }, [hideAmounts, react])

  // with the chibi on, it plays the reactions; the face only closes its eyes / dozes
  let shown: Reaction = chibiOn ? 'idle' : reaction
  if (shown === 'idle') {
    if (hideAmounts) shown = 'shy'
    else if (night) shown = 'sleepy'
  }

  // turned off: the reactions above still run (the chibi plays them), the face is not shown
  if (!visible) return null

  return (
    <motion.button
      type="button"
      onClick={() => {
        haptic(8)
        showAssistant()
      }}
      whileTap={{ scale: 0.92 }}
      aria-label={t('hare.tapHint')}
      title={t('hare.tapHint')}
      className="absolute -top-2 -left-1 z-10 rounded-3xl p-0.5"
    >
      <PixelHare reaction={shown} tick={chibiOn ? 0 : tick} size={60} />
    </motion.button>
  )
}
