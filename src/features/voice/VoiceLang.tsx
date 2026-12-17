import { useTranslation } from 'react-i18next'
import { haptic } from '../../shared/lib/haptic'
import { usePrefs, useVoiceLang, type Language } from '../../shared/prefs/store'

const OPTIONS: { id: Language; short: string; name: string }[] = [
  { id: 'uk', short: 'УКР', name: 'Українська' },
  { id: 'ru', short: 'РУС', name: 'Русский' },
  { id: 'en', short: 'ENG', name: 'English' },
]

/** Which language voice input listens for — small switch next to the microphone. */
export function VoiceLangPicker({ full = false }: { full?: boolean }) {
  const { t } = useTranslation()
  const lang = useVoiceLang()
  const setVoiceLang = usePrefs((s) => s.setVoiceLang)
  return (
    <div className="flex items-center gap-2" role="radiogroup" aria-label={t('voice.lang')}>
      <span className="text-sm text-muted">{t('voice.lang')}</span>
      <div className="flex gap-1 rounded-full bg-surface-2/70 p-0.5 ring-1 ring-line">
        {OPTIONS.map((o) => (
          <button
            key={o.id}
            type="button"
            role="radio"
            aria-checked={lang === o.id}
            aria-label={o.name}
            onClick={() => {
              haptic(5)
              setVoiceLang(o.id)
            }}
            className={`min-h-8 rounded-full px-3 text-xs font-semibold transition-colors ${
              lang === o.id ? 'bg-accent text-accent-contrast' : 'text-muted hover:text-text'
            }`}
          >
            {full ? o.name : o.short}
          </button>
        ))}
      </div>
    </div>
  )
}
