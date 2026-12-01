import { DEFAULT_SETTINGS } from '@todi/core';
import { describe, expect, it, vi } from 'vitest';
import { connectSpotify, type ConnectDeps } from '../src/main/spotify/connect';
import { SpotifyError, type SpotifyTokens } from '../src/main/spotify/types';

const tokens: SpotifyTokens = { accessToken: 'AT', refreshToken: 'RT', expiresAt: 9e12 };
function deps(over: Partial<ConnectDeps> = {}) {
  const store = { set: vi.fn(), get: vi.fn(() => null), clear: vi.fn() };
  const d: ConnectDeps = {
    clientId: '0123456789abcdef0123456789abcdef',
    openUrl: vi.fn(),
    waitForRedirect: vi.fn(async () => 'CODE'),
    exchange: vi.fn(async () => tokens),
    tokens: store,
    settings: { ...DEFAULT_SETTINGS },
    findPlaylist: vi.fn(async () => ({ uri: 'spotify:playlist:1111111111111111111111', name: 'Binaural Focus' })),
    saveSettings: vi.fn(async () => undefined),
    ...over,
  };
  return d;
}

describe('connectSpotify', () => {
  it('empty client id → not set up message, no browser', async () => {
    const d = deps({ clientId: '' });
    expect(await connectSpotify(d)).toEqual({ ok: false, message: "Spotify isn't set up yet." });
    expect(d.openUrl).not.toHaveBeenCalled();
  });

  it('success stores tokens and saves the found playlist', async () => {
    const d = deps();
    expect(await connectSpotify(d)).toEqual({ ok: true, playlistName: 'Binaural Focus' });
    expect(d.tokens.set).toHaveBeenCalledWith(tokens);
    expect(d.findPlaylist).toHaveBeenCalled();
    expect(d.saveSettings).toHaveBeenCalledWith({ spotifyPlaylistUri: 'spotify:playlist:1111111111111111111111', spotifyPlaylistName: 'Binaural Focus' });
  });

  it('keeps an existing playlist', async () => {
    const d = deps({ settings: { ...DEFAULT_SETTINGS, spotifyPlaylistUri: 'spotify:playlist:2222222222222222222222', spotifyPlaylistName: 'Mine' } });
    expect(await connectSpotify(d)).toEqual({ ok: true, playlistName: 'Mine' });
    expect(d.findPlaylist).not.toHaveBeenCalled();
    expect(d.saveSettings).not.toHaveBeenCalled();
  });

  it('denied → message, no tokens stored', async () => {
    const d = deps({
      waitForRedirect: vi.fn(async () => {
        throw new SpotifyError('denied');
      }),
    });
    expect(await connectSpotify(d)).toEqual({ ok: false, message: "Spotify wasn't connected." });
    expect(d.tokens.set).not.toHaveBeenCalled();
  });

  it.each([
    ['timeout', 'Connecting to Spotify timed out — try again.'],
    ['port-busy', "Another app is using Todi's Spotify sign-in port. Close it and try again."],
    ['offline', "Couldn't connect to Spotify — try again."],
  ] as const)('%s → message', async (kind, message) => {
    const d = deps({
      waitForRedirect: vi.fn(async () => {
        throw new SpotifyError(kind);
      }),
    });
    expect(await connectSpotify(d)).toEqual({ ok: false, message });
  });

  it('opens the authorize URL with the same state the listener waits for', async () => {
    const d = deps();
    await connectSpotify(d);
    const url = new URL((d.openUrl as ReturnType<typeof vi.fn>).mock.calls[0]![0] as string);
    const waitArgs = (d.waitForRedirect as ReturnType<typeof vi.fn>).mock.calls[0]![0] as { state: string; port: number; timeoutMs: number };
    expect(url.searchParams.get('state')).toBe(waitArgs.state);
    expect(waitArgs.state.length).toBeGreaterThanOrEqual(32);
    expect(waitArgs).toMatchObject({ port: 43821, timeoutMs: 300_000 });
    expect(url.searchParams.get('client_id')).toBe('0123456789abcdef0123456789abcdef');
  });

  it('still connects when the playlist search fails', async () => {
    const d = deps({
      findPlaylist: vi.fn(async () => {
        throw new SpotifyError('offline');
      }),
    });
    expect(await connectSpotify(d)).toEqual({ ok: true, playlistName: null });
    expect(d.tokens.set).toHaveBeenCalled();
  });
});
