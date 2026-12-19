import {
  CheckCircle2,
  ChevronRight,
  ExternalLink,
  KeyRound,
  Stethoscope,
  Trash2,
} from 'lucide-react'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { PixelHare } from '../hare/PixelHare'
import { getSetting, setSetting, useSetting } from '../../shared/db/settings'
import { PrimaryButton, TextField } from '../../shared/ui/Field'
import { GlassCard } from '../../shared/ui/GlassCard'
import { Switch } from '../../shared/ui/Switch'
import { toast } from '../../shared/ui/Toast'
import { hasSecret, readSecret, saveSecret } from '../security/secrets'
import { rememberError } from '../assistant/ask'
import { usePrefs } from '../../shared/prefs/store'
import {
  AiError,
  askJson,
  listModels,
  pickLite,
  pickModel,
  readTimings,
  type ModelInfo,
} from './gemini'
import { modelFor } from './model'
import { Segmented } from '../../shared/ui/Segmented'

/** the i18n key for an AI error */
export const aiErrorKey = (e: unknown) =>
  `ai.err_${e instanceof AiError ? e.kind : 'other'}` as 'ai.err_other'

/** Settings → AI: the Gemini key, the model, what the assistant may see. */
export function AiSection() {
  const { t } = useTranslation()
  const { assistant, setAssistant } = usePrefs()
  const secrets = useSetting('secrets')
  const model = useSetting('ai.model')
  const speed = useSetting('ai.speed')
  const fastModel = useSetting('ai.fastModel')
  const [timings, setTimings] = useState(readTimings)
  // the list shows (and changes) the model of the mode picked above
  const shownModel = speed === 'fast' ? (fastModel ?? model) : model
  const share = useSetting('ai.shareNumbers')
  const hasKey = !!secrets['ai.gemini']
  const [key, setKey] = useState('')
  const [busy, setBusy] = useState(false)
  const [models, setModels] = useState<ModelInfo[]>([])

  // with a key: load the list of models for the picker
  useEffect(() => {
    if (!hasKey) return
    let alive = true
    void readSecret('ai.gemini').then(async (k) => {
      if (!k) return
      try {
        const list = await listModels(k)
        if (!alive) return
        setModels(list)
        // the light model for the fast mode: if none yet or the saved one is gone
        const lite = pickLite(list)
        const cur = await getSetting('ai.fastModel')
        if (lite && (!cur || !list.some((m) => m.id === cur)))
          await setSetting('ai.fastModel', lite)
      } catch {
        /* offline — the saved model is still used */
      }
    })
    return () => {
      alive = false
    }
  }, [hasKey])

  const connect = async () => {
    const value = key.trim()
    if (!value) return
    setBusy(true)
    try {
      const list = await listModels(value)
      const best = pickModel(list)
      if (!best) throw new AiError('no models', 'model')
      await saveSecret('ai.gemini', value)
      await setSetting('ai.model', best)
      await setSetting('ai.fastModel', pickLite(list) ?? null)
      setModels(list)
      setKey('')
      toast(t('ai.connected'))
    } catch (e) {
      toast(t(aiErrorKey(e)), 'error')
    } finally {
      setBusy(false)
    }
  }

  const [lastError, setLastError] = useState(() => {
    try {
      return localStorage.getItem('ai.lastError')
    } catch {
      return null
    }
  })

  /** a tiny real question to the chosen model — shows what exactly is wrong */
  const check = async () => {
    setBusy(true)
    try {
      const k = await readSecret('ai.gemini')
      if (!k) throw new Error((await hasSecret('ai.gemini')) ? 'key locked by PIN' : 'no key')
      const started = performance.now()
      await askJson<{ ok?: boolean }>({
        key: k,
        model: await modelFor(k),
        system: 'Answer with JSON {"ok": true}.',
        history: [{ role: 'user', text: 'ping' }],
        fast: 'parse',
      })
      localStorage.removeItem('ai.lastError')
      setLastError(null)
      setTimings(readTimings())
      toast(t('ai.checkOk', { s: ((performance.now() - started) / 1000).toFixed(1) }))
    } catch (e) {
      rememberError(e)
      setLastError(localStorage.getItem('ai.lastError'))
      toast(
        e instanceof Error && /locked/.test(e.message) ? t('assistant.locked') : t(aiErrorKey(e)),
        'error',
      )
    } finally {
      setBusy(false)
    }
  }

  const disconnect = async () => {
    await saveSecret('ai.gemini', null)
    await setSetting('ai.model', null)
    await setSetting('ai.fastModel', null)
    setModels([])
    toast(t('ai.disconnected'))
  }

  const master = (
    <GlassCard className="flex items-center gap-3">
      <span className="min-w-0 flex-1">
        <span className="block font-medium">{t('ai.enabled')}</span>
        <span className="block text-sm text-muted">{t('ai.enabledHint')}</span>
      </span>
      <Switch checked={assistant} onChange={setAssistant} label={t('ai.enabled')} />
    </GlassCard>
  )
  // turned off: only the switch (and a word on how to get it back)
  if (!assistant)
    return (
      <>
        {master}
        <p className="px-1 text-sm text-muted">{t('ai.offNote')}</p>
      </>
    )

  return (
    <>
      {master}
      <GlassCard className="flex flex-col gap-3">
        <p className="text-sm leading-relaxed text-muted">{t('ai.intro')}</p>
        {!hasKey ? (
          <>
            <ol className="flex list-decimal flex-col gap-1.5 pl-5 text-sm text-muted marker:text-lavender">
              <li>{t('ai.step1')}</li>
              <li>{t('ai.step2')}</li>
              <li>{t('ai.step3')}</li>
            </ol>
            <a
              href="https://aistudio.google.com/apikey"
              target="_blank"
              rel="noreferrer"
              className="flex min-h-12 items-center justify-center gap-2 rounded-2xl bg-surface-2/70 text-sm font-medium text-lavender ring-1 ring-line"
            >
              <ExternalLink size={16} aria-hidden />
              aistudio.google.com
            </a>
            <TextField
              label={t('ai.key')}
              type="password"
              autoComplete="off"
              value={key}
              onChange={(e) => setKey(e.target.value)}
              placeholder="AIza…"
            />
            <PrimaryButton disabled={busy || !key.trim()} onClick={() => void connect()}>
              <KeyRound size={18} />
              {busy ? t('ai.checking') : t('ai.connect')}
            </PrimaryButton>
          </>
        ) : (
          <>
            <p className="flex items-center gap-2 font-medium">
              <CheckCircle2 size={18} className="text-income" aria-hidden />
              {t('ai.ready')}
            </p>
            <div className="flex flex-col gap-1.5 text-sm">
              <span className="text-muted">{t('ai.speed')}</span>
              <Segmented<'fast' | 'smart'>
                ariaLabel={t('ai.speed')}
                value={speed}
                onChange={(v) => void setSetting('ai.speed', v)}
                options={[
                  { value: 'fast', label: t('ai.speedFast') },
                  { value: 'smart', label: t('ai.speedSmart') },
                ]}
              />
              <span className="text-xs text-muted">
                {speed === 'fast' ? t('ai.speedFastHint') : t('ai.speedSmartHint')}
              </span>
            </div>
            <label className="flex flex-col gap-1.5 text-sm">
              <span className="text-muted">
                {t(speed === 'fast' ? 'ai.modelFast' : 'ai.modelSmart')}
              </span>
              <select
                value={shownModel ?? ''}
                onChange={(e) =>
                  void setSetting(speed === 'fast' ? 'ai.fastModel' : 'ai.model', e.target.value)
                }
                className="min-h-11 w-full rounded-xl bg-surface-2/80 px-3 ring-1 ring-line outline-none focus:ring-2 focus:ring-accent-soft"
              >
                {shownModel && !models.some((m) => m.id === shownModel) && (
                  <option value={shownModel}>{shownModel}</option>
                )}
                {models.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.label} ({m.id})
                  </option>
                ))}
              </select>
            </label>
            <div className="flex flex-wrap items-center gap-x-5">
              <button
                type="button"
                disabled={busy}
                onClick={() => void check()}
                className="flex min-h-11 items-center gap-2 text-sm font-medium text-lavender disabled:opacity-50"
              >
                <Stethoscope size={16} aria-hidden />
                {busy ? t('ai.checking') : t('ai.check')}
              </button>
              <button
                type="button"
                onClick={() => void disconnect()}
                className="flex min-h-11 items-center gap-2 text-sm font-medium text-expense"
              >
                <Trash2 size={16} aria-hidden />
                {t('ai.disconnect')}
              </button>
            </div>
            {timings.length > 0 && (
              <div className="rounded-xl bg-surface-2/60 px-3 py-2 text-xs leading-relaxed text-muted">
                <p className="font-medium">{t('ai.timings')}</p>
                {timings.map((x) => (
                  <p key={x.at} className="tabular break-words">
                    {(x.ms / 1000).toFixed(1)} с · {x.model}
                    {x.thinking !== '—' ? ` · ${x.thinking}` : ''}
                    {x.photo ? ' · 📷' : ''}
                    {x.tries > 1 ? ` · ${t('ai.tries', { n: x.tries })}` : ''}
                  </p>
                ))}
              </div>
            )}
            {lastError && (
              <p className="rounded-xl bg-surface-2/60 px-3 py-2 text-xs leading-snug break-words text-muted">
                <span className="font-medium">{t('ai.lastError')}:</span> {lastError}
              </p>
            )}
          </>
        )}
      </GlassCard>

      <GlassCard className="flex flex-col gap-3">
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="font-medium">{t('ai.share')}</p>
            <p className="text-sm text-muted">{t('ai.shareHint')}</p>
          </div>
          <Switch
            checked={share}
            onChange={(v) => void setSetting('ai.shareNumbers', v)}
            label={t('ai.share')}
          />
        </div>
      </GlassCard>

      <p className="px-1 text-xs leading-relaxed text-muted">{t('ai.privacy')}</p>
      <Link
        to="/hare"
        className="glass flex min-h-14 items-center gap-3 rounded-2xl px-3 hover:bg-surface-2/40"
      >
        <PixelHare reaction="wave" size={44} />
        <span className="flex-1 text-sm font-medium">{t('hare.openGallery')}</span>
        <ChevronRight size={18} className="text-muted" aria-hidden />
      </Link>
    </>
  )
}
