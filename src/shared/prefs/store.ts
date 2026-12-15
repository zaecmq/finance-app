import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type { CurrencyCode } from '../lib/money'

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
  hideAmounts: boolean
  displayCurrency: CurrencyCode
  /** account picked on Home (undefined = total balance) */
  homeAccountId?: string
  /** account picked in Analytics (undefined = all accounts) */
  analyticsAccountId?: string
  setTheme: (t: ThemeMode) => void
  setLanguage: (l: Language) => void
  setGlass: (g: boolean) => void
  toggleHideAmounts: () => void
  setDisplayCurrency: (c: CurrencyCode) => void
  setHomeAccountId: (id: string | undefined) => void
  setAnalyticsAccountId: (id: string | undefined) => void
}

export const usePrefs = create<PrefsState>()(
  persist(
    (set) => ({
      theme: 'dark',
      language: 'uk',
      glass: true,
      hideAmounts: false,
      displayCurrency: 'UAH',
      setTheme: (theme) => set({ theme }),
      setLanguage: (language) => set({ language }),
      setGlass: (glass) => set({ glass }),
      toggleHideAmounts: () => set((s) => ({ hideAmounts: !s.hideAmounts })),
      setDisplayCurrency: (displayCurrency) => set({ displayCurrency }),
      setHomeAccountId: (homeAccountId) => set({ homeAccountId }),
      setAnalyticsAccountId: (analyticsAccountId) => set({ analyticsAccountId }),
    }),
    { name: 'ui-prefs', version: 1 },
  ),
)
