// Player settings: sound, haptics, language. Persisted through the Storage interface.
import { detectLang, type Lang } from './i18n/i18n.ts';
import type { Storage } from './storage/storage.ts';

const KEY = 'henna-night.settings.v1';

export interface Settings {
  sound: boolean;
  haptics: boolean;
  lang: Lang;
}

export async function loadSettings(storage: Storage): Promise<Settings> {
  const fallback: Settings = { sound: true, haptics: true, lang: detectLang(navigator.languages ?? [navigator.language]) };
  const raw = await storage.get(KEY);
  if (!raw) return fallback;
  try {
    return { ...fallback, ...(JSON.parse(raw) as Partial<Settings>) };
  } catch {
    return fallback;
  }
}

export function saveSettings(storage: Storage, s: Settings): Promise<void> {
  return storage.set(KEY, JSON.stringify(s));
}
