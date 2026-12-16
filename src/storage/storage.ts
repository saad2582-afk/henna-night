// One key/value Storage interface: Capacitor Preferences natively, localStorage in the browser.
import { Capacitor } from '@capacitor/core';
import { Preferences } from '@capacitor/preferences';

export interface Storage {
  get(key: string): Promise<string | null>;
  set(key: string, value: string): Promise<void>;
}

export class LocalStorage implements Storage {
  async get(key: string): Promise<string | null> {
    try {
      return window.localStorage.getItem(key);
    } catch {
      return null;
    }
  }
  async set(key: string, value: string): Promise<void> {
    try {
      window.localStorage.setItem(key, value);
    } catch {
      /* private mode / quota: progress just isn't kept */
    }
  }
}

export class PreferencesStorage implements Storage {
  async get(key: string): Promise<string | null> {
    return (await Preferences.get({ key })).value;
  }
  async set(key: string, value: string): Promise<void> {
    await Preferences.set({ key, value });
  }
}

export class MemoryStorage implements Storage {
  private readonly map = new Map<string, string>();
  async get(key: string): Promise<string | null> {
    return this.map.get(key) ?? null;
  }
  async set(key: string, value: string): Promise<void> {
    this.map.set(key, value);
  }
}

export function createStorage(): Storage {
  return Capacitor.isNativePlatform() ? new PreferencesStorage() : new LocalStorage();
}
