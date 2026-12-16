import { Check, Pipette, Sparkles } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { ACCENTS, type AccentId, type BackgroundMode } from '../../shared/prefs/palette'
import { usePrefs } from '../../shared/prefs/store'
import { Label } from '../../shared/ui/Field'
import { Segmented } from '../../shared/ui/Segmented'
import { Switch } from '../../shared/ui/Switch'

/** Settings → Appearance: accent colour, background, gradient — with a small live preview. */
export function LookSection() {
  const { t } = useTranslation()
  const {
    accent,
    customAccent,
    accentBase,
    background,
    gradient,
    setAccent,
    setBackground,
    setGradient,
  } = usePrefs()
  const ids = Object.keys(ACCENTS) as Exclude<AccentId, 'custom'>[]

  return (
    <div className="flex flex-col gap-4">
      <div>
        <Label>{t('look.accent')}</Label>
        <div className="flex flex-wrap gap-2.5" role="radiogroup" aria-label={t('look.accent')}>
          {ids.map((id) => (
            <button
              key={id}
              type="button"
              role="radio"
              aria-checked={accent === id}
              aria-label={t(`look.c.${id}`)}
              title={t(`look.c.${id}`)}
              onClick={() => setAccent(id)}
              className="grid size-11 place-items-center rounded-full ring-offset-2 ring-offset-bg transition-transform active:scale-90"
              style={{
                background: gradient
                  ? `linear-gradient(135deg, ${ACCENTS[id].base}, ${ACCENTS[id].second})`
                  : ACCENTS[id].base,
                boxShadow:
                  accent === id ? `0 0 0 2px var(--bg), 0 0 0 4px ${ACCENTS[id].base}` : undefined,
              }}
            >
              {accent === id && <Check size={18} className="text-white" strokeWidth={3} />}
            </button>
          ))}
          {/* any colour: the native picker sits on top of the swatch */}
          <label
            className="relative grid size-11 cursor-pointer place-items-center overflow-hidden rounded-full"
            title={t('look.c.custom')}
            style={{
              background:
                accent === 'custom'
                  ? customAccent
                  : 'conic-gradient(#ef4444, #f59e0b, #22c55e, #06b6d4, #3b82f6, #a855f7, #ef4444)',
              boxShadow:
                accent === 'custom' ? `0 0 0 2px var(--bg), 0 0 0 4px ${customAccent}` : undefined,
            }}
          >
            {accent === 'custom' ? (
              <Check size={18} className="text-white" strokeWidth={3} />
            ) : (
              <Pipette size={17} className="text-white drop-shadow" />
            )}
            <input
              type="color"
              aria-label={t('look.c.custom')}
              value={accent === 'custom' ? customAccent : accentBase}
              onChange={(e) => setAccent('custom', e.target.value)}
              className="absolute inset-0 cursor-pointer opacity-0"
            />
          </label>
        </div>
      </div>

      <div>
        <Label>{t('look.background')}</Label>
        <Segmented<BackgroundMode>
          ariaLabel={t('look.background')}
          size="sm"
          value={background}
          onChange={setBackground}
          options={[
            { value: 'glow', label: t('look.bg.glow') },
            { value: 'flow', label: t('look.bg.flow') },
            { value: 'plain', label: t('look.bg.plain') },
          ]}
        />
        <p className="mt-1.5 px-1 text-xs text-muted">{t(`look.bgHint.${background}`)}</p>
      </div>

      <div className="flex items-center gap-3">
        <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-accent/20 text-lavender">
          <Sparkles size={18} aria-hidden />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block font-medium">{t('look.gradient')}</span>
          <span className="block text-sm text-muted">{t('look.gradientHint')}</span>
        </span>
        <Switch checked={gradient} onChange={setGradient} label={t('look.gradient')} />
      </div>

      {/* live preview: the same classes as the real screens use */}
      <div className="glass flex flex-col gap-3 rounded-2xl p-3" aria-hidden>
        <div className="flex items-center gap-2">
          <span className="inline-flex min-h-9 items-center rounded-full bg-accent px-4 text-sm font-semibold text-accent-contrast">
            {t('look.previewButton')}
          </span>
          <span className="inline-flex min-h-9 items-center rounded-full bg-accent/20 px-3 text-sm font-medium text-lavender">
            {t('look.previewChip')}
          </span>
          <span className="ml-auto text-sm font-semibold text-income">+1 250 ₴</span>
          <span className="text-sm font-semibold text-expense">−320 ₴</span>
        </div>
        <div className="h-2.5 overflow-hidden rounded-full bg-surface-2">
          <div className="h-full w-2/3 rounded-full bg-accent" />
        </div>
      </div>
    </div>
  )
}
