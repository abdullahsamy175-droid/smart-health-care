import { describe, expect, it } from 'vitest';
import i18n, { directionOf } from './index';

describe('i18n', () => {
  it('knows which languages are right-to-left', () => {
    expect(directionOf('en')).toBe('ltr');
    expect(directionOf('ar')).toBe('rtl');
    expect(directionOf('ar-EG')).toBe('rtl');
  });

  it('sets the page language and direction when the language changes', async () => {
    i18n.addResourceBundle('ar', 'translation', { app: { name: 'الرعاية الصحية الذكية' } });
    await i18n.changeLanguage('ar');
    expect(document.documentElement).toHaveAttribute('dir', 'rtl');
    expect(document.documentElement).toHaveAttribute('lang', 'ar');
    expect(i18n.t('app.name')).toBe('الرعاية الصحية الذكية');
    expect(i18n.t('app.tagline')).toMatch(/One medical record/); // missing keys fall back to English
    await i18n.changeLanguage('en');
    expect(document.documentElement).toHaveAttribute('dir', 'ltr');
  });
});
