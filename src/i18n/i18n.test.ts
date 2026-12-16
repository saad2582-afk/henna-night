import { describe, expect, it } from 'vitest';
import ar from './ar.json';
import en from './en.json';
import { detectLang, t } from './i18n.ts';

describe('i18n', () => {
  it('every key in en.json exists in ar.json, and vice versa', () => {
    expect(Object.keys(ar).sort()).toEqual(Object.keys(en).sort());
  });

  it('no empty strings, and placeholders match between languages', () => {
    const ph = (s: string) => (s.match(/\{\w+\}/g) ?? []).sort();
    for (const k of Object.keys(en) as (keyof typeof en)[]) {
      expect(en[k].trim(), k).not.toBe('');
      expect(ar[k].trim(), k).not.toBe('');
      expect(ph(ar[k]), k).toEqual(ph(en[k]));
    }
  });

  it('defaults to Arabic when the device language starts with "ar"', () => {
    expect(detectLang(['ar-SA', 'en'])).toBe('ar');
    expect(detectLang(['ar'])).toBe('ar');
    expect(detectLang(['en-GB', 'ar'])).toBe('en');
    expect(detectLang([])).toBe('en');
  });

  it('fills placeholders', () => {
    expect(t('level_n', { n: 7 }, 'en')).toBe('Level 7');
    expect(t('level_n', { n: 7 }, 'ar')).toBe('المستوى 7');
  });
});
