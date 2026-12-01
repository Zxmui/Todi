import { DEFAULT_SETTINGS, type Settings } from '@todi/core';
import { describe, expect, it, vi } from 'vitest';
import { createSettingsCache } from '../src/main/settings-cache';

const saved: Settings = { ...DEFAULT_SETTINGS, musicEnabled: false, spotifyPlaylistUri: 'spotify:playlist:1111111111111111111111', spotifyPlaylistName: 'Mine' };

describe('createSettingsCache', () => {
  it('starts with defaults', () => {
    expect(createSettingsCache(async () => saved).current()).toEqual(DEFAULT_SETTINGS);
  });

  it('fresh loads from the database and updates the cache', async () => {
    const c = createSettingsCache(async () => saved);
    expect(await c.fresh()).toEqual(saved);
    expect(c.current()).toEqual(saved);
  });

  it('fresh falls back to the cache when loading fails, and recovers later', async () => {
    const load = vi.fn<() => Promise<Settings>>().mockRejectedValueOnce(new Error('offline')).mockResolvedValue(saved);
    const c = createSettingsCache(load);
    expect(await c.fresh()).toEqual(DEFAULT_SETTINGS);
    expect(await c.fresh()).toEqual(saved);
  });

  it('set replaces the cache', () => {
    const c = createSettingsCache(async () => saved);
    c.set(saved);
    expect(c.current()).toEqual(saved);
  });
});
