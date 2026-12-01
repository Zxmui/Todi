import { DEFAULT_SETTINGS, type Settings } from '@todi/core';

/**
 * Last known settings, refreshed from the database whenever it matters.
 * A failed load (e.g. no network yet at sign-in) keeps the last known values
 * and is simply retried on the next `fresh()`.
 */
export function createSettingsCache(load: () => Promise<Settings>) {
  let cached: Settings = { ...DEFAULT_SETTINGS };
  return {
    current: (): Settings => cached,
    set(s: Settings): void {
      cached = s;
    },
    async fresh(): Promise<Settings> {
      try {
        cached = await load();
      } catch {
        // keep the last known settings
      }
      return cached;
    },
  };
}
