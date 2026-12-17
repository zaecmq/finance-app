import {
  ArrowLeftRight,
  Camera,
  Check,
  Loader2,
  Mic,
  PencilLine,
  Plus,
  Sparkles,
  Square,
  X,
} from 'lucide-react'
import { aiErrorKey } from '../ai/AiSection'
import {
  aiParseText,
  aiReadReceipt,
  receiptCategories,
  receiptDrafts,
  type AiContext,
} from '../ai/smartInput'
import { LockedKeyError, NoKeyError, rememberError } from '../assistant/ask'
import { useHare } from '../hare/store'
import { photoForAi } from '../receipt/scan'
import { Switch } from '../../shared/ui/Switch'
import { usePrefs } from '../../shared/prefs/store'
import type { QuickReceipt } from '../../app/nav'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useSpeech } from '../voice/useSpeech'
import { VoiceLangPicker } from '../voice/VoiceLang'
import { useVoiceLang } from '../../shared/prefs/store'
import { prepareSpoken } from '../voice/words'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router-dom'
import { useAccountSheet, useQuickSheet, useTxSheet } from '../../app/nav'
import { useAccounts, useCategories, useCategoryName } from '../../shared/data/hooks'
import { db } from '../../shared/db/db'
import { setSetting, useSetting } from '../../shared/db/settings'
import type { Transaction } from '../../shared/db/types'
import { shortDayLabel } from '../../shared/lib/dates'
import { haptic } from '../../shared/lib/haptic'
import { formatMoney } from '../../shared/lib/money'
import { rateOf } from '../../shared/lib/rates'
import { Chip, IconBadge, PrimaryButton } from '../../shared/ui/Field'
import { Sheet } from '../../shared/ui/Sheet'
import { toast } from '../../shared/ui/Toast'
import { useRates } from '../rates/useRates'
import { parseQuick, type QuickDraft } from './parse'

const EXAMPLES = [
  'кава 60',
  'таксі 150 моно',
  'зп 25 000',
  '+500 кешбек',
  'зняв 1000 моно',
  'продукти 640 вчора',
]

/** "кава 60" → preview → save. Several entries: separate with ";" or new lines. */
export function QuickSheet() {
  const { t, i18n } = useTranslation()
  const lang = i18n.language
  const { open, text: initial, voice: voiceOnOpen, receipt: presetReceipt, hide } = useQuickSheet()
  const voiceLang = useVoiceLang()
  const speech = useSpeech(voiceLang)
  const showDraft = useTxSheet((s) => s.showDraft)
  const showAccount = useAccountSheet((s) => s.show)
  const accounts = useAccounts()
  const categories = useCategories()
  const catName = useCategoryName()
  const learned = useSetting('quick.learned')
  const lastAccountId = useSetting('tx.lastAccountId')
  const { rates } = useRates()
  const [text, setTextRaw] = useState('')
  const input = useRef<HTMLTextAreaElement>(null)
  // the "ШІ" button: drafts the AI made for this exact text, or a receipt it read
  const assistantOn = usePrefs((s) => s.assistant)
  const hasAiKey = !!useSetting('secrets')['ai.gemini']
  // the AI buttons show whenever the assistant is on; without a key they lead to its settings
  const aiOn = assistantOn
  const navigate = useNavigate()
  const needKey = () => {
    if (hasAiKey) return false
    toast(t('smart.needKey'))
    hide()
    setTimeout(() => navigate('/settings/ai'), 300)
    return true
  }
  const [ai, setAi] = useState<{ for: string; drafts: QuickDraft[] } | null>(null)
  const [receipt, setReceipt] = useState<QuickReceipt | null>(null)
  const [aiBusy, setAiBusy] = useState<'text' | 'photo' | null>(null)
  const photoInput = useRef<HTMLInputElement>(null)
  const setText = (v: string | ((prev: string) => string)) => {
    setReceipt(null)
    setTextRaw(v)
  }

  const listen = () =>
    void speech.start((said) => {
      const line = prepareSpoken(said)
      setText((prev) => (prev.trim() ? `${prev.trim().replace(/[;,]$/, '')}; ${line}` : line))
    })

  useEffect(() => {
    if (!open) {
      speech.stop()
      return
    }
    setTextRaw(initial)
    setAi(null)
    setReceipt(presetReceipt)
    // opened with the microphone button → listen at once, no keyboard
    if (voiceOnOpen && speech.supported) {
      listen()
      return
    }
    // focus after the sheet animation so the keyboard opens on phones
    const id = setTimeout(() => input.current?.focus(), 120)
    return () => clearTimeout(id)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only when the sheet opens
  }, [open, initial, voiceOnOpen, presetReceipt])

  useEffect(() => {
    if (!speech.error) return
    const key =
      speech.error === 'not-allowed' || speech.error === 'service-not-allowed'
        ? 'voice.denied'
        : speech.error === 'network'
          ? 'voice.offline'
          : speech.error === 'offline-pack'
            ? 'voice.offlinePack'
            : speech.error === 'no-speech'
              ? 'voice.noSpeech'
              : 'voice.failed'
    toast(t(key), 'error')
  }, [speech.error, t])

  const drafts = useMemo(
    () =>
      parseQuick(text, {
        accounts,
        categories,
        learned,
        defaultAccountId: lastAccountId,
        rates,
      }),
    [text, accounts, categories, learned, lastAccountId, rates],
  )
  const aiCtx: AiContext = {
    accounts,
    categories,
    catName,
    defaultAccountId: lastAccountId,
    rates,
    lang,
  }
  const shown: (QuickDraft | null)[] = receipt
    ? receiptDrafts(receipt.r, receipt.split, aiCtx)
    : ai && ai.for === text
      ? ai.drafts
      : drafts

  const aiFailed = (e: unknown) => {
    rememberError(e)
    useHare.getState().react('sad', 3000)
    toast(
      e instanceof NoKeyError
        ? t('assistant.noKey')
        : e instanceof LockedKeyError
          ? t('assistant.locked')
          : t(aiErrorKey(e)),
      'error',
    )
  }
  const runAiText = async () => {
    if (needKey()) return
    const said = text
    setAiBusy('text')
    useHare.getState().react('thinking', 0)
    try {
      const list = await aiParseText(said, aiCtx)
      if (!list.length) throw new Error('nothing found')
      setAi({ for: said, drafts: list })
      useHare.getState().react('happy', 2400)
    } catch (e) {
      aiFailed(e)
    } finally {
      setAiBusy(null)
    }
  }
  const runAiPhoto = async (file: File) => {
    setAiBusy('photo')
    useHare.getState().react('thinking', 0)
    try {
      const { photo, base64 } = await photoForAi(file)
      const r = await aiReadReceipt(base64, aiCtx)
      if (r.kind === 'other' || !(r.total > 0)) {
        useHare.getState().react('surprised', 2400)
        toast(t('smart.notReceipt'), 'error')
        return
      }
      setTextRaw('')
      setReceipt({ r, photo, split: false })
      useHare.getState().react('happy', 2400)
    } catch (e) {
      aiFailed(e)
    } finally {
      setAiBusy(null)
    }
  }

  const ready = shown.filter(
    (d): d is QuickDraft =>
      !!d && !!d.accountId && d.amount > 0 && (d.type !== 'transfer' || !!d.toAccountId),
  )
  const byId = new Map(accounts.map((a) => [a.id, a]))
  const cats = new Map(categories.map((c) => [c.id, c]))
  const noAccounts = accounts.filter((a) => !a.archived).length === 0

  const save = async () => {
    if (!ready.length || ready.length !== shown.length) return
    const rows = ready.map(
      (d) =>
        ({
          type: d.type,
          accountId: d.accountId!,
          toAccountId: d.type === 'transfer' ? d.toAccountId : undefined,
          amount: d.amount,
          currency: d.currency,
          toAmount: d.toAmount,
          fxRate: d.currency === 'UAH' ? undefined : rateOf(d.currency, rates),
          categoryId: d.type === 'transfer' ? undefined : d.categoryId,
          tagIds: [],
          note: d.note,
          date: d.date,
          ...(d.type === 'expense' && d.cashback ? { cashback: d.cashback } : {}),
          ...(receipt?.photo ? { receiptImage: receipt.photo } : {}),
          source: receipt ? 'receipt' : 'quick_text',
        }) as unknown as Transaction,
    )
    await db.transactions.bulkAdd(rows)
    void setSetting('tx.lastAccountId', rows[rows.length - 1]!.accountId)
    haptic()
    toast(rows.length > 1 ? t('quick.savedMany', { count: rows.length }) : t('tx.added'))
    setText('')
    setAi(null)
    hide()
  }

  const correct = (d: QuickDraft) => {
    hide()
    showDraft(d)
  }

  return (
    <Sheet open={open} onClose={hide} title={t('quick.title')}>
      <div className="flex flex-col gap-3">
        <div className="relative">
          <textarea
            ref={input}
            value={speech.listening ? speech.interim || text : text}
            readOnly={speech.listening}
            rows={2}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault()
                void save()
              }
            }}
            enterKeyHint="done"
            placeholder={t('quick.placeholder')}
            className={`min-h-14 w-full resize-none rounded-2xl bg-surface-2/80 py-3 pl-4 text-lg text-text ring-1 ring-line outline-none placeholder:text-muted/70 focus:ring-2 focus:ring-accent-soft ${speech.supported ? 'pr-14' : 'pr-4'}`}
          />
          {speech.supported && (
            <button
              type="button"
              onClick={() => (speech.listening ? speech.stop() : listen())}
              aria-label={speech.listening ? t('voice.stop') : t('voice.say')}
              aria-pressed={speech.listening}
              className={`absolute top-2 right-2 grid size-10 place-items-center rounded-full transition-colors ${
                speech.listening
                  ? 'animate-pulse bg-expense text-white'
                  : 'bg-accent/15 text-lavender hover:bg-accent/25'
              }`}
            >
              {speech.listening ? <Square size={16} fill="currentColor" /> : <Mic size={18} />}
            </button>
          )}
        </div>
        {speech.listening && (
          <p className="-mt-1 px-1 text-sm text-lavender">{t('voice.listening')}</p>
        )}
        {speech.supported && !speech.listening && (
          <div className="-mt-1 px-1">
            <VoiceLangPicker />
          </div>
        )}

        {aiOn && !speech.listening && (
          <div className="flex flex-wrap gap-2">
            {text.trim() ? (
              <Chip active={aiBusy === 'text'} onClick={() => !aiBusy && void runAiText()}>
                {aiBusy === 'text' ? (
                  <Loader2 size={16} className="animate-spin" aria-hidden />
                ) : (
                  <Sparkles size={16} aria-hidden />
                )}
                {aiBusy === 'text' ? t('smart.thinking') : t('smart.parse')}
              </Chip>
            ) : (
              <Chip
                active={aiBusy === 'photo'}
                onClick={() => !aiBusy && photoInput.current?.click()}
              >
                {aiBusy === 'photo' ? (
                  <Loader2 size={16} className="animate-spin" aria-hidden />
                ) : (
                  <Camera size={16} aria-hidden />
                )}
                {aiBusy === 'photo' ? t('smart.reading') : t('smart.photo')}
              </Chip>
            )}
            <input
              ref={photoInput}
              type="file"
              accept="image/*"
              hidden
              onChange={(e) => {
                const f = e.target.files?.[0]
                e.target.value = ''
                if (f) void runAiPhoto(f)
              }}
            />
          </div>
        )}
        {ai && ai.for === text && !receipt && (
          <p className="-mt-1 px-1 text-xs text-lavender">{t('smart.byAi')}</p>
        )}

        {receipt && (
          <div className="flex flex-col gap-2 rounded-2xl bg-surface-2/60 p-3 ring-1 ring-line">
            <div className="flex items-center gap-2">
              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium">
                  {receipt.r.store || t('smart.receipt')}
                </span>
                <span className="block text-xs text-muted">
                  {t('smart.receiptInfo', {
                    total: formatMoney(Math.round(receipt.r.total * 100), receipt.r.currency, {
                      lang,
                    }),
                    count: receipt.r.items.length,
                  })}
                </span>
              </span>
              <button
                type="button"
                aria-label={t('common.close')}
                onClick={() => setReceipt(null)}
                className="grid size-9 place-items-center rounded-full text-muted hover:bg-surface-2"
              >
                <X size={16} />
              </button>
            </div>
            {receiptCategories(receipt.r) > 1 && (
              <div className="flex items-center gap-3">
                <span className="min-w-0 flex-1 text-sm">{t('smart.split')}</span>
                <Switch
                  checked={receipt.split}
                  onChange={(v) => setReceipt({ ...receipt, split: v })}
                  label={t('smart.split')}
                />
              </div>
            )}
          </div>
        )}

        {!text.trim() && !receipt && (
          <div className="flex flex-col gap-2">
            <p className="px-1 text-sm text-muted">{t('quick.hint')}</p>
            <div className="-mx-1 flex flex-wrap gap-2 px-1">
              {EXAMPLES.map((ex) => (
                <Chip key={ex} onClick={() => setText(ex)}>
                  {ex}
                </Chip>
              ))}
            </div>
          </div>
        )}

        {noAccounts && (
          <PrimaryButton tone="ghost" onClick={() => showAccount()}>
            <Plus size={18} />
            {t('accounts.new')}
          </PrimaryButton>
        )}

        {shown.map((d, i) => {
          if (!d)
            return (
              <div
                key={i}
                className="rounded-2xl bg-surface-2/40 px-3 py-3 text-sm text-muted ring-1 ring-line"
              >
                {t('quick.noAmount')}
              </div>
            )
          const acc = d.accountId ? byId.get(d.accountId) : undefined
          const to = d.toAccountId ? byId.get(d.toAccountId) : undefined
          const cat = d.categoryId ? cats.get(d.categoryId) : undefined
          const isTransfer = d.type === 'transfer'
          const title = isTransfer ? t('actions.transfer') : catName(cat)
          const sub = [
            isTransfer
              ? `${acc?.name ?? '?'} → ${to?.name ?? '?'}`
              : (acc?.name ?? t('quick.noAccount')),
            d.note && !isTransfer ? d.note : '',
            shortDayLabel(d.date, lang, {
              today: t('dates.today'),
              yesterday: t('dates.yesterday'),
            }),
            d.converted
              ? `= ${formatMoney(d.converted.amount, d.converted.currency, { lang })}`
              : '',
            d.type === 'expense' && d.cashback
              ? t('tx.cashbackShort', { amount: formatMoney(d.cashback, d.currency, { lang }) })
              : '',
          ]
            .filter(Boolean)
            .join(' · ')
          return (
            <div
              key={i}
              className="flex items-center gap-3 rounded-2xl bg-surface-2/50 px-2.5 py-2 ring-1 ring-line"
            >
              {isTransfer ? (
                <IconBadge icon={ArrowLeftRight} color="#A78BFA" size={42} />
              ) : (
                <IconBadge
                  icon={cat?.icon ?? 'circle-ellipsis'}
                  color={cat?.color ?? '#94A3B8'}
                  size={42}
                />
              )}
              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium">{title}</span>
                <span className="block truncate text-sm text-muted">{sub}</span>
              </span>
              <span
                className={`tabular shrink-0 text-right font-semibold ${d.type === 'income' ? 'text-income' : isTransfer ? 'text-muted' : ''}`}
              >
                {formatMoney(d.type === 'expense' ? -d.amount : d.amount, d.currency, {
                  lang,
                  signed: d.type === 'income',
                })}
                {d.toAmount !== undefined && to && (
                  <span className="block text-xs font-normal">
                    → {formatMoney(d.toAmount, to.currency, { lang })}
                  </span>
                )}
              </span>
              <button
                type="button"
                aria-label={t('quick.correct')}
                onClick={() => correct(d)}
                className="grid size-10 shrink-0 place-items-center rounded-full text-muted hover:bg-surface-2 hover:text-text"
              >
                <PencilLine size={18} />
              </button>
            </div>
          )
        })}

        {(text.trim() || receipt) && (
          <PrimaryButton
            disabled={!ready.length || ready.length !== shown.length}
            onClick={() => void save()}
          >
            <Check size={18} />
            {ready.length > 1 ? t('quick.saveMany', { count: ready.length }) : t('common.save')}
          </PrimaryButton>
        )}
        {(text.trim() || receipt) && ready.length > 0 && (
          <p className="px-1 text-center text-xs text-muted">{t('quick.correctHint')}</p>
        )}
      </div>
    </Sheet>
  )
}
