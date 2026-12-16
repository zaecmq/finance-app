import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { GlassCard } from '../../shared/ui/GlassCard'
import { Page } from '../../shared/ui/Page'
import { PixelHare } from './PixelHare'
import { REACTION_IDS, REACTIONS, type Reaction } from './store'

/** All the hare's reactions side by side; tap one to play it again. */
export function HareGallery() {
  const { t } = useTranslation()
  const [ticks, setTicks] = useState<Partial<Record<Reaction, number>>>({})
  return (
    <Page title={t('hare.gallery')} back="/settings/ai">
      <div className="mx-auto grid w-full max-w-2xl grid-cols-3 gap-3 sm:grid-cols-4">
        {REACTION_IDS.map((r) => (
          <GlassCard key={r} padded={false} className="overflow-visible">
            <button
              type="button"
              onClick={() => setTicks((s) => ({ ...s, [r]: (s[r] ?? 0) + 1 }))}
              className="flex w-full flex-col items-center gap-1 p-2 pt-4 text-center"
            >
              <PixelHare reaction={r} tick={ticks[r] ?? 0} size={80} />
              <span className="text-xs font-semibold">{r}</span>
              <span className="text-[11px] leading-tight text-muted">{REACTIONS[r]}</span>
            </button>
          </GlassCard>
        ))}
      </div>
    </Page>
  )
}
