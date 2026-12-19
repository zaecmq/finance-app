import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { DISPLAY_CURRENCIES } from '../lib/money'
import type { SkinId } from '../../features/chibi/sprites'
import { accentColors, contrastOn, type AccentId, type BackgroundMode } from './palette'

export type ThemeMode = 'dark' | 'light' | 'system'
export type Language = 'uk' | 'en' | 'ru'

/**
 * Interface preferences of this device (theme, language…).
 * Kept in localStorage so the theme applies before the app loads.
 * The key 'ui-prefs' is also read by the inline script in index.html.
 */
interface PrefsState {
  theme: ThemeMode
  language: Language
  glass: boolean
  /** accent colour: a preset or 'custom' (customAccent) */
  accent: AccentId
  customAccent: string
  /** derived from the accent, kept so index.html can paint it before the app loads */
  accentBase: string
  accentSecond: string
  accentContrast: string
  background: BackgroundMode
  /** buttons and bars as a two-colour gradient */
  gradient: boolean
  /** the pixel chibi on Home */
  chibi: boolean
  chibiSkin: SkinId
  /** the assistant's own name; empty = the character's default (Зайко, Мурчик…) */
  assistantName: string
  /** the AI assistant as a whole (off: no chat, no AI calls) */
  assistant: boolean
  /** language of voice input; unset = the interface language */
  voiceLang?: Language
  hideAmounts: boolean
  /** currency of totals; one of displayCurrencies */
  displayCurrency: string
  /** the 3 currencies on the UAH / USD / EUR switch (any currency can be picked) */
  displayCurrencies: string[]
  /** account picked on Home (undefined = total balance) */
  homeAccountId?: string
  /** account picked in Analytics (undefined = all accounts) */
  analyticsAccountId?: string
  setTheme: (t: ThemeMode) => void
  setLanguage: (l: Language) => void
  setGlass: (g: boolean) => void
  setAccent: (a: AccentId, custom?: string) => void
  setBackground: (b: BackgroundMode) => void
  setGradient: (g: boolean) => void
  setChibi: (on: boolean) => void
  setChibiSkin: (s: SkinId) => void
  setVoiceLang: (l: Language) => void
  setAssistantName: (name: string) => void
  setAssistant: (on: boolean) => void
  toggleHideAmounts: () => void
  setDisplayCurrency: (c: string) => void
  setDisplayCurrencies: (list: string[]) => void
  setHomeAccountId: (id: string | undefined) => void
  setAnalyticsAccountId: (id: string | undefined) => void
}

export const usePrefs = create<PrefsState>()(
  persist(
    (set) => ({
      theme: 'dark',
      language: 'uk',
      glass: true,
      accent: 'violet',
      customAccent: '#10b981',
      accentBase: '#8b5cf6',
      accentSecond: '#ec4899',
      accentContrast: '#ffffff',
      background: 'glow',
      gradient: false,
      chibi: true,
      chibiSkin: 'hare',
      assistantName: '',
      assistant: true,
      hideAmounts: false,
      displayCurrency: 'UAH',
      displayCurrencies: [...DISPLAY_CURRENCIES],
      setTheme: (theme) => set({ theme }),
      setLanguage: (language) => set({ language }),
      setGlass: (glass) => set({ glass }),
      setAccent: (accent, custom) =>
        set((s) => {
          const customAccent = custom ?? s.customAccent
          const { base, second } = accentColors(accent, customAccent)
          return {
            accent,
            customAccent,
            accentBase: base,
            accentSecond: second,
            accentContrast: contrastOn(base),
          }
        }),
      setBackground: (background) => set({ background }),
      setGradient: (gradient) => set({ gradient }),
      setChibi: (chibi) => set({ chibi }),
      setChibiSkin: (chibiSkin) => set({ chibiSkin }),
      setVoiceLang: (voiceLang) => set({ voiceLang }),
      setAssistantName: (assistantName) => set({ assistantName: assistantName.slice(0, 24) }),
      setAssistant: (assistant) => set({ assistant }),
      toggleHideAmounts: () => set((s) => ({ hideAmounts: !s.hideAmounts })),
      setDisplayCurrency: (displayCurrency) => set({ displayCurrency }),
      setDisplayCurrencies: (displayCurrencies) =>
        set((s) => ({
          displayCurrencies,
          // the current total currency was replaced → take the first one of the new set
          displayCurrency: displayCurrencies.includes(s.displayCurrency)
            ? s.displayCurrency
            : (displayCurrencies[0] ?? 'UAH'),
        })),
      setHomeAccountId: (homeAccountId) => set({ homeAccountId }),
      setAnalyticsAccountId: (analyticsAccountId) => set({ analyticsAccountId }),
    }),
    { name: 'ui-prefs', version: 1 },
  ),
)

/** the language voice input listens for (the interface language unless picked) */
export const useVoiceLang = (): Language => usePrefs((s) => s.voiceLang ?? s.language)
