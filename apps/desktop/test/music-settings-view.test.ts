// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SpotifyStatus } from '../src/preload/api';
import { mountMusicSettings, type MusicSettingsApi } from '../src/renderer/music-settings-view';

const html = readFileSync(path.join(__dirname, '../src/renderer/main.html'), 'utf8');
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const flush = () => new Promise((r) => setTimeout(r, 0));
const status = (over: Partial<SpotifyStatus> = {}): SpotifyStatus => ({
  configured: true,
  connected: false,
  needsReconnect: false,
  playlistName: null,
  musicEnabled: true,
  ...over,
});
function api(s: SpotifyStatus, over: Partial<MusicSettingsApi> = {}): MusicSettingsApi {
  return {
    spotifyStatus: vi.fn(async () => s),
    connectSpotify: vi.fn(async () => ({ ok: true as const, playlistName: 'Binaural Focus' })),
    disconnectSpotify: vi.fn(async () => undefined),
    setPlaylistLink: vi.fn(async () => ({ ok: true as const, name: 'My Mix' })),
    setMusicEnabled: vi.fn(async () => ({ ok: true as const })),
    ...over,
  };
}

beforeEach(() => {
  document.documentElement.innerHTML = html.replace(/<script[^>]*><\/script>/, '');
});

describe('music settings', () => {
  it('not configured shows the message and disables Connect', async () => {
    await mountMusicSettings(document, api(status({ configured: false })));
    expect($('spotify-status').textContent).toBe("Spotify isn't set up yet.");
    expect($<HTMLButtonElement>('spotify-connect').disabled).toBe(true);
  });

  it('not connected shows Connect Spotify', async () => {
    await mountMusicSettings(document, api(status()));
    expect($('spotify-status').textContent).toBe('Not connected');
    expect($('spotify-connect').textContent).toBe('Connect Spotify');
    expect($('spotify-disconnect').hidden).toBe(true);
  });

  it('connected shows playlist and Disconnect', async () => {
    await mountMusicSettings(document, api(status({ connected: true, playlistName: 'Binaural Focus' })));
    expect($('spotify-status').textContent).toBe('Connected — ♪ Binaural Focus');
    expect($('spotify-connect').hidden).toBe(true);
    expect($('spotify-disconnect').hidden).toBe(false);
    expect($('spotify-disconnect').textContent).toBe('Disconnect Spotify');
  });

  it('needsReconnect shows Reconnect Spotify', async () => {
    await mountMusicSettings(document, api(status({ needsReconnect: true })));
    expect($('spotify-status').textContent).toBe('Spotify needs reconnecting.');
    expect($('spotify-connect').textContent).toBe('Reconnect Spotify');
  });

  it('music checkbox reflects and saves the setting', async () => {
    const a = api(status({ connected: true, musicEnabled: false }));
    await mountMusicSettings(document, a);
    const box = $<HTMLInputElement>('music-enabled');
    expect(box.checked).toBe(false);
    box.checked = true;
    box.dispatchEvent(new Event('change'));
    expect(a.setMusicEnabled).toHaveBeenCalledWith(true);
  });

  it('a failed music toggle is undone and explained', async () => {
    const a = api(status({ connected: true, musicEnabled: true }), {
      setMusicEnabled: vi.fn(async () => ({ ok: false as const, message: "Couldn't save — check your connection." })),
    });
    await mountMusicSettings(document, a);
    const box = $<HTMLInputElement>('music-enabled');
    box.checked = false;
    box.dispatchEvent(new Event('change'));
    await flush();
    expect(box.checked).toBe(true);
    expect($('music-message').textContent).toBe("Couldn't save — check your connection.");
  });

  it('re-renders when the window regains focus', async () => {
    const a = api(status({ connected: true, playlistName: 'Binaural Focus' }));
    await mountMusicSettings(document, a);
    (a.spotifyStatus as ReturnType<typeof vi.fn>).mockResolvedValue(status({ needsReconnect: true }));
    window.dispatchEvent(new Event('focus'));
    await flush();
    expect($('spotify-connect').textContent).toBe('Reconnect Spotify');
    expect($('spotify-status').textContent).toBe('Spotify needs reconnecting.');
  });

  it('a bad link shows the error message', async () => {
    const a = api(status({ connected: true }), { setPlaylistLink: vi.fn(async () => ({ ok: false as const, message: "That's not a Spotify playlist link." })) });
    await mountMusicSettings(document, a);
    $<HTMLInputElement>('playlist-link').value = 'https://open.spotify.com/album/1A2GTWGtFfWp7KSQTwWOyo';
    $('playlist-use').click();
    await flush();
    expect($('music-message').textContent).toBe("That's not a Spotify playlist link.");
  });

  it('connect failure shows its message', async () => {
    const a = api(status(), { connectSpotify: vi.fn(async () => ({ ok: false as const, message: "Spotify wasn't connected." })) });
    await mountMusicSettings(document, a);
    $('spotify-connect').click();
    await flush();
    expect($('music-message').textContent).toBe("Spotify wasn't connected.");
  });
});
