import { useEffect, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { usePrefs } from '../../shared/prefs/store'
import { GlassCard } from '../../shared/ui/GlassCard'
import { Label, TextField } from '../../shared/ui/Field'
import { Switch } from '../../shared/ui/Switch'
import { COLS, ROWS, SKINS, TAIL_MARGIN, drawChibi, type SkinId } from './sprites'

function SkinPreview({ skin, hoodie }: { skin: SkinId; hoodie: string }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const el = ref.current
    const ctx = el?.getContext('2d')
    if (!el || !ctx) return
    const px = 2
    const dpr = Math.min(3, window.devicePixelRatio || 1)
    // room on the left for the tail
    const w = COLS + TAIL_MARGIN
    el.width = w * px * dpr
    el.height = ROWS * px * dpr
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.imageSmoothingEnabled = false
    ctx.clearRect(0, 0, w * px, ROWS * px)
    drawChibi(ctx, { skin, frame: 1, x: TAIL_MARGIN * px, y: 0, px, hoodie })
  }, [skin, hoodie])
  return (
    <canvas
      ref={ref}
      aria-hidden
      style={{ width: (COLS + TAIL_MARGIN) * 2, height: ROWS * 2, imageRendering: 'pixelated' }}
    />
  )
}

/**
 * Settings → Appearance: the pixel character. It walks on Home and is also the assistant
 * (its face in the chat), so the skin picker stays even with the walking chibi off.
 */
export function CharacterSection() {
  const { t } = useTranslation()
  const { chibi, chibiSkin, accentBase, setChibi, setChibiSkin, assistant } = usePrefs()
  const assistantName = usePrefs((s) => s.assistantName)
  const setAssistantName = usePrefs((s) => s.setAssistantName)
  return (
    <GlassCard className="flex flex-col gap-4">
      <div className="flex items-center gap-3">
        <span className="min-w-0 flex-1">
          <span className="block font-medium">{t('chibi.title')}</span>
          <span className="block text-sm text-muted">
            {t(assistant ? 'chibi.hintAssistant' : 'chibi.hint')}
          </span>
        </span>
        <Switch checked={chibi} onChange={setChibi} label={t('chibi.title')} />
      </div>
      {(chibi || assistant) && (
        <div>
          <Label>{t('chibi.skin')}</Label>
          <div className="grid grid-cols-4 gap-2" role="radiogroup" aria-label={t('chibi.skin')}>
            {SKINS.map((s) => (
              <button
                key={s}
                type="button"
                role="radio"
                aria-checked={chibiSkin === s}
                onClick={() => setChibiSkin(s)}
                className={`flex flex-col items-center gap-1.5 rounded-2xl p-2 pt-3 ring-1 transition-colors ${
                  chibiSkin === s ? 'bg-accent/15 ring-accent' : 'bg-surface-2/50 ring-line'
                }`}
              >
                <SkinPreview skin={s} hoodie={accentBase} />
                <span className="text-xs font-medium">{t(`chibi.skins.${s}`)}</span>
              </button>
            ))}
          </div>
          {chibi && <p className="mt-2 px-1 text-xs text-muted">{t('chibi.tips')}</p>}
          {!chibi && assistant && (
            <p className="mt-2 px-1 text-xs text-muted">{t('chibi.offAssistant')}</p>
          )}
        </div>
      )}
      {assistant && (
        <TextField
          label={t('chibi.name')}
          value={assistantName}
          maxLength={24}
          placeholder={t(`buddy.names.${chibiSkin}`)}
          onChange={(e) => setAssistantName(e.target.value)}
        />
      )}
    </GlassCard>
  )
}
