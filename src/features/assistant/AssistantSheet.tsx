import { ArrowRight, Mic, RotateCcw, SendHorizontal, Square } from 'lucide-react'
import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router-dom'
import { create } from 'zustand'
import { useQuickSheet, useTxSheet } from '../../app/nav'
import { Sheet } from '../../shared/ui/Sheet'
import { AiError } from '../ai/gemini'
import { aiErrorKey } from '../ai/AiSection'
import { PixelHare } from '../hare/PixelHare'
import { useHare } from '../hare/store'
import { useRates } from '../rates/useRates'
import { useSpeech } from '../voice/useSpeech'
import { usePrefs, useVoiceLang } from '../../shared/prefs/store'
import { BUDDY_ANIMAL, useBuddyName } from '../hare/buddy'
import { LockedKeyError, NoKeyError, askAssistant, rememberError } from './ask'
import type { AssistantAction } from './guide'

interface Msg {
  role: 'user' | 'model'
  text: string
  action?: AssistantAction
  /** a message from the app itself (error, "connect AI") — not sent to the AI */
  local?: boolean
  /** technical reason of an error, shown small */
  detail?: string
  /** the question to send again */
  retry?: string
}

/** The chat with the hare: open from Home (tap the hare). Kept only while the app is open. */
export const useAssistant = create<{
  open: boolean
  messages: Msg[]
  show: () => void
  hide: () => void
  push: (m: Msg) => void
}>((set) => ({
  open: false,
  messages: [],
  show: () => set({ open: true }),
  hide: () => set({ open: false }),
  push: (m) => set((s) => ({ messages: [...s.messages, m].slice(-40) })),
}))

const ROUTES: Partial<Record<AssistantAction, string>> = {
  open_transactions: '/transactions',
  open_analytics: '/analytics',
  open_savings: '/savings',
  open_accounts: '/accounts',
  open_categories: '/categories',
  open_payments: '/payments',
  open_wishlist: '/wishlist',
  open_money: '/money',
  open_monobank: '/monobank',
  open_bingx: '/bingx',
  open_markets: '/markets',
  open_ai_settings: '/settings/ai',
  open_security: '/settings/security',
  open_data: '/settings/data',
  open_reminders: '/settings/reminders',
}

export function AssistantSheet() {
  const { t, i18n } = useTranslation()
  const { open, messages, hide, push } = useAssistant()
  const hare = useHare()
  const navigate = useNavigate()
  const showTx = useTxSheet((s) => s.show)
  const showQuick = useQuickSheet((s) => s.show)
  const { rates } = useRates()
  const speech = useSpeech(useVoiceLang())
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const list = useRef<HTMLDivElement>(null)
  const name = useBuddyName()
  const skin = usePrefs((s) => s.chibiSkin)

  // say hello when the chat opens
  useEffect(() => {
    if (open) useHare.getState().react('wave', 2200)
  }, [open])

  // keep the newest message in view
  useEffect(() => {
    list.current?.lastElementChild?.scrollIntoView({ block: 'end', behavior: 'smooth' })
  }, [messages.length, busy])

  const send = async (q: string) => {
    const question = q.trim()
    if (!question || busy) return
    setText('')
    // the app's own notes and the questions that failed are not part of the conversation
    const prev = useAssistant.getState().messages
    const history = [
      ...prev.filter((m, i) => !m.local && !prev[i + 1]?.local),
      { role: 'user' as const, text: question },
    ]
    push({ role: 'user', text: question })
    setBusy(true)
    useHare.getState().react('thinking', 0)
    try {
      const r = await askAssistant(
        history.map((m) => ({ role: m.role, text: m.text })),
        { name, animal: BUDDY_ANIMAL[skin], lang: i18n.language, rates },
      )
      push({ role: 'model', text: r.reply, action: r.action === 'none' ? undefined : r.action })
      useHare.getState().react(r.reaction, 4000)
    } catch (e) {
      rememberError(e)
      if (e instanceof NoKeyError) {
        push({ role: 'model', text: t('assistant.noKey'), action: 'open_ai_settings', local: true })
        useHare.getState().react('explain', 4000)
      } else if (e instanceof LockedKeyError) {
        push({ role: 'model', text: t('assistant.locked'), local: true, retry: question })
        useHare.getState().react('shy', 4000)
      } else {
        push({
          role: 'model',
          text: t(aiErrorKey(e)),
          action:
            e instanceof AiError && (e.kind === 'model' || e.kind === 'key')
              ? 'open_ai_settings'
              : undefined,
          local: true,
          detail: e instanceof Error ? e.message.slice(0, 220) : String(e),
          retry: question,
        })
        useHare.getState().react('sad', 3000)
      }
    } finally {
      setBusy(false)
    }
  }

  const run = (a: AssistantAction) => {
    hide()
    // let the chat close first (it owns a history entry), then go
    setTimeout(() => {
      if (a === 'add_expense') showTx('expense')
      else if (a === 'add_income') showTx('income')
      else if (a === 'add_transfer') showTx('transfer')
      else if (a === 'quick_input') showQuick()
      else if (ROUTES[a]) navigate(ROUTES[a]!)
    }, 350)
  }

  const suggestions = [t('assistant.s1'), t('assistant.s2'), t('assistant.s3'), t('assistant.s4')]

  const footer = (
    <form
      className="flex items-end gap-2"
      onSubmit={(e) => {
        e.preventDefault()
        void send(text)
      }}
    >
      <textarea
        value={speech.listening ? speech.interim || text : text}
        readOnly={speech.listening}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault()
            void send(text)
          }
        }}
        rows={1}
        placeholder={t('assistant.placeholder', { name })}
        className="max-h-28 min-h-12 flex-1 resize-none rounded-2xl bg-surface-2/80 px-4 py-3 text-[15px] ring-1 ring-line outline-none placeholder:text-muted/70 focus:ring-2 focus:ring-accent-soft"
      />
      {speech.supported && !text.trim() ? (
        <button
          type="button"
          onClick={() =>
            speech.listening ? speech.stop() : void speech.start((said) => void send(said))
          }
          aria-label={speech.listening ? t('voice.stop') : t('voice.say')}
          className={`grid size-12 shrink-0 place-items-center rounded-full ${
            speech.listening ? 'animate-pulse bg-expense text-white' : 'bg-accent/15 text-lavender'
          }`}
        >
          {speech.listening ? <Square size={16} fill="currentColor" /> : <Mic size={20} />}
        </button>
      ) : (
        <button
          type="submit"
          disabled={busy || !text.trim()}
          aria-label={t('assistant.send')}
          className="grid size-12 shrink-0 place-items-center rounded-full bg-accent text-white disabled:opacity-40"
        >
          <SendHorizontal size={20} />
        </button>
      )}
    </form>
  )

  return (
    <Sheet open={open} onClose={hide} title={name} footer={footer}>
      <div className="flex flex-col gap-3">
        <div className="flex justify-center pt-1">
          <PixelHare reaction={hare.reaction} tick={hare.tick} size={120} />
        </div>
        <div ref={list} className="flex flex-col gap-2.5">
          <Bubble role="model" text={t('assistant.hello', { name })} />
          {messages.map((m, i) => (
            <div key={i} className="flex flex-col gap-1.5">
              <Bubble role={m.role} text={m.text} />
              {m.detail && (
                <p className="max-w-[85%] px-2 text-[11px] leading-snug break-words text-muted/80">
                  {m.detail}
                </p>
              )}
              {m.retry && i === messages.length - 1 && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void send(m.retry!)}
                  className="flex min-h-10 items-center gap-1.5 self-start rounded-full px-4 text-sm font-medium ring-1 ring-line hover:bg-surface-2/60"
                >
                  <RotateCcw size={15} aria-hidden />
                  {t('assistant.retry')}
                </button>
              )}
              {m.action && (
                <button
                  type="button"
                  onClick={() => run(m.action!)}
                  className="flex min-h-10 items-center gap-1.5 self-start rounded-full bg-accent/15 px-4 text-sm font-medium text-lavender ring-1 ring-accent/30"
                >
                  {t(`assistant.act_${m.action}` as 'assistant.act_none')}
                  <ArrowRight size={15} aria-hidden />
                </button>
              )}
            </div>
          ))}
          <AnimatePresence>
            {busy && (
              <motion.div
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0 }}
                className="self-start rounded-2xl rounded-bl-md bg-surface-2/70 px-4 py-2.5 text-sm text-muted"
              >
                {t('assistant.thinking', { name })}
              </motion.div>
            )}
          </AnimatePresence>
          {messages.length === 0 && (
            <div className="flex flex-wrap gap-2 pt-1">
              {suggestions.map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => void send(s)}
                  className="min-h-10 rounded-full px-3.5 text-left text-sm ring-1 ring-line hover:bg-surface-2/60"
                >
                  {s}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </Sheet>
  )
}

function Bubble({ role, text }: { role: 'user' | 'model'; text: string }) {
  const mine = role === 'user'
  return (
    <motion.div
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      className={`max-w-[85%] rounded-2xl px-4 py-2.5 text-[15px] leading-relaxed whitespace-pre-wrap ${
        mine
          ? 'self-end rounded-br-md bg-accent text-white'
          : 'self-start rounded-bl-md bg-surface-2/80 ring-1 ring-line'
      }`}
    >
      {text}
    </motion.div>
  )
}
