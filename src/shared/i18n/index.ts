import i18n from 'i18next'
import { initReactI18next } from 'react-i18next'
import en from './locales/en'
import ru from './locales/ru'
import uk, { type Messages } from './locales/uk'

function savedLanguage(): string {
  try {
    return JSON.parse(localStorage.getItem('ui-prefs') ?? '{}').state?.language ?? 'uk'
  } catch {
    return 'uk'
  }
}

void i18n.use(initReactI18next).init({
  resources: { uk: { translation: uk }, en: { translation: en }, ru: { translation: ru } },
  lng: savedLanguage(),
  fallbackLng: 'uk',
  interpolation: { escapeValue: false },
})

declare module 'i18next' {
  interface CustomTypeOptions {
    resources: { translation: Messages }
  }
}

export default i18n
