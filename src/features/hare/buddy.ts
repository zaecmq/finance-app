import { useTranslation } from 'react-i18next'
import i18n from '../../shared/i18n'
import { usePrefs } from '../../shared/prefs/store'
import type { SkinId } from '../chibi/sprites'

/**
 * The assistant is the chibi the user picked: its name and emoji follow the skin
 * (or the name typed in Settings → Appearance).
 */
export const BUDDY_EMOJI: Record<SkinId, string> = {
  hare: '🐰',
  cat: '🐱',
  fox: '🦊',
  penguin: '🐧',
}

/** what kind of animal it is, for the AI's instructions */
export const BUDDY_ANIMAL: Record<SkinId, string> = {
  hare: 'зайчик',
  cat: 'котик',
  fox: 'лисичка',
  penguin: 'пінгвінчик',
}

/** the assistant's name now: the typed one or the character's default */
export function useBuddyName(): string {
  const { t } = useTranslation()
  const skin = usePrefs((s) => s.chibiSkin)
  const custom = usePrefs((s) => s.assistantName)
  return custom.trim() || t(`buddy.names.${skin}`)
}

/**
 * Keeps {{buddy}} and {{buddyEmoji}} available in every translation, so texts like
 * "{{buddy}} думає…" use the current name without passing it everywhere.
 */
export function useBuddyVariables() {
  const name = useBuddyName()
  const skin = usePrefs((s) => s.chibiSkin)
  // set right away (not in an effect) so the very first texts already have the name
  setBuddyVariables(name, BUDDY_EMOJI[skin])
}

function setBuddyVariables(buddy: string, buddyEmoji: string) {
  const vars = i18n.options.interpolation?.defaultVariables
  if (vars?.buddy === buddy && vars?.buddyEmoji === buddyEmoji) return
  i18n.options.interpolation = {
    ...i18n.options.interpolation,
    defaultVariables: { buddy, buddyEmoji },
  }
}
