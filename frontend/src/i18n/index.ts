import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import { en } from './en';

export const LANGUAGES = {
  en: { label: 'English', dir: 'ltr' },
  // ar: { label: 'العربية', dir: 'rtl' },  ← add ar.ts (typed as Resources) and uncomment
} as const;
export type Language = keyof typeof LANGUAGES;

/** Right-to-left languages flip the whole layout through the dir attribute. */
export function directionOf(lang: string): 'ltr' | 'rtl' {
  return ['ar', 'fa', 'he', 'ur'].includes(lang.split('-')[0]!) ? 'rtl' : 'ltr';
}

i18n.on('languageChanged', (lang) => {
  document.documentElement.lang = lang;
  document.documentElement.dir = directionOf(lang);
});

void i18n.use(initReactI18next).init({
  lng: 'en',
  fallbackLng: 'en',
  resources: { en: { translation: en } },
  interpolation: { escapeValue: false }, // React already escapes
  returnNull: false,
});

export default i18n;
