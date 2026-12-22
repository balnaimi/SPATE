import i18n from 'i18next'
import { initReactI18next } from 'react-i18next'
import ar from '../../locales/ar.json'
import en from '../../locales/en.json'

/** English is always the initial language and the fallback for every key. */
void i18n.use(initReactI18next).init({
  resources: {
    ar: { translation: ar },
    en: { translation: en }
  },
  lng: 'en',
  fallbackLng: 'en',
  interpolation: { escapeValue: false }
})

export default i18n
