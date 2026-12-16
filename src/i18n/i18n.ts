// Arabic / English UI strings. Arabic is the default when the device language starts with "ar".
import ar from './ar.json';
import en from './en.json';

export type Lang = 'ar' | 'en';
export type Key = keyof typeof en;

const TABLES: Record<Lang, Record<Key, string>> = { en, ar };

let current: Lang = 'en';

export function detectLang(languages: readonly string[]): Lang {
  return languages[0]?.toLowerCase().startsWith('ar') ? 'ar' : 'en';
}

export function setLang(lang: Lang): void {
  current = lang;
  if (typeof document !== 'undefined') {
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
  }
}

export function getLang(): Lang {
  return current;
}

export function t(key: Key, params: Record<string, string | number> = {}, lang: Lang = current): string {
  const s = TABLES[lang][key] ?? TABLES.en[key] ?? key;
  return s.replace(/\{(\w+)\}/g, (_, k: string) => String(params[k] ?? `{${k}}`));
}

export const TITLE_EN = en.app_title;
export const TITLE_AR = ar.app_title;
