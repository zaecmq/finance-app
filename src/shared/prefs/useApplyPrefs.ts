import { useEffect } from 'react'
import i18n from '../i18n'
import { usePrefs } from './store'
import { applyLook } from './palette'

const THEME_COLORS = { dark: '#07050D', light: '#F6F4FB' } as const

/** Applies theme, glass effect and language to the page whenever they change. */
export function useApplyPrefs(): void {
  const theme = usePrefs((s) => s.theme)
  const glass = usePrefs((s) => s.glass)
  const language = usePrefs((s) => s.language)
  const accent = usePrefs((s) => s.accent)
  const customAccent = usePrefs((s) => s.customAccent)
  const background = usePrefs((s) => s.background)
  const gradient = usePrefs((s) => s.gradient)

  useEffect(() => {
    applyLook({ accent, customAccent, background, gradient })
  }, [accent, customAccent, background, gradient])

  useEffect(() => {
    const media = window.matchMedia('(prefers-color-scheme: light)')
    const apply = () => {
      const resolved = theme === 'system' ? (media.matches ? 'light' : 'dark') : theme
      document.documentElement.dataset.theme = resolved
      document
        .querySelector('meta[name="theme-color"]')
        ?.setAttribute('content', THEME_COLORS[resolved])
    }
    apply()
    if (theme !== 'system') return
    media.addEventListener('change', apply)
    return () => media.removeEventListener('change', apply)
  }, [theme])

  useEffect(() => {
    if (glass) delete document.documentElement.dataset.glass
    else document.documentElement.dataset.glass = 'off'
  }, [glass])

  useEffect(() => {
    document.documentElement.lang = language
    if (i18n.language !== language) void i18n.changeLanguage(language)
  }, [language])
}
