import { useEffect, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { usePrefs } from '../../shared/prefs/store'
import { GlassCard } from '../../shared/ui/GlassCard'
import { Label } from '../../shared/ui/Field'
import { Switch } from '../../shared/ui/Switch'
import { COLS, ROWS, SKINS, drawChibi, type SkinId } from './sprites'

function SkinPreview({ skin, hoodie }: { skin: SkinId; hoodie: string }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const el = ref.current
    const ctx = el?.getContext('2d')
    if (!el || !ctx) return
    const px = 2
    const dpr = Math.min(3, window.devicePixelRatio || 1)
    el.width = COLS * px * dpr
    el.height = ROWS * px * dpr
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.imageSmoothingEnabled = false
    ctx.clearRect(0, 0, COLS * px, ROWS * px)
    drawChibi(ctx, { skin, frame: 1, x: 0, y: 0, px, hoodie })
  }, [skin, hoodie])
  return (
    <canvas
      ref={ref}
      aria-hidden
      style={{ width: COLS * 2, height: ROWS * 2, imageRendering: 'pixelated' }}
    />
  )
}

/** Settings → Appearance: the pixel character on Home (on/off, which one). */
export function CharacterSection() {
  const { t } = useTranslation()
  const { chibi, chibiSkin, accentBase, setChibi, setChibiSkin, homeHare, setHomeHare, assistant } =
    usePrefs()
  return (
    <GlassCard className="flex flex-col gap-4">
      {/* the hare belongs to the assistant: with the assistant off there is nothing to show */}
      {assistant && (
        <>
          <div className="flex items-center gap-3">
            <span className="min-w-0 flex-1">
              <span className="block font-medium">{t('hare.homeTitle')}</span>
              <span className="block text-sm text-muted">{t('hare.homeHint')}</span>
            </span>
            <Switch checked={homeHare} onChange={setHomeHare} label={t('hare.homeTitle')} />
          </div>
          <div className="h-px bg-line" />
        </>
      )}
      <div className="flex items-center gap-3">
        <span className="min-w-0 flex-1">
          <span className="block font-medium">{t('chibi.title')}</span>
          <span className="block text-sm text-muted">{t('chibi.hint')}</span>
        </span>
        <Switch checked={chibi} onChange={setChibi} label={t('chibi.title')} />
      </div>
      {chibi && (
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
          <p className="mt-2 px-1 text-xs text-muted">{t('chibi.tips')}</p>
        </div>
      )}
    </GlassCard>
  )
}
