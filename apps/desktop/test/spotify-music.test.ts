import { DEFAULT_SETTINGS, type Settings } from '@todi/core';
import { describe, expect, it, vi } from 'vitest';
import type { SpotifyClient, SpotifyDevice } from '../src/main/spotify/client';
import { pickDevice, startMusic } from '../src/main/spotify/music';
import { SpotifyError } from '../src/main/spotify/types';

const PLAYLIST = 'spotify:playlist:1111111111111111111111';
const settings: Settings = { ...DEFAULT_SETTINGS, spotifyPlaylistUri: PLAYLIST, spotifyPlaylistName: 'Binaural Focus' };
const pc: SpotifyDevice = { id: 'pc', name: 'DESKTOP-TODI', type: 'Computer', isActive: false };
const otherPc: SpotifyDevice = { id: 'laptop', name: 'LAPTOP', type: 'Computer', isActive: false };
const phone: SpotifyDevice = { id: 'phone', name: 'Phone', type: 'Smartphone', isActive: true };

function client(deviceLists: SpotifyDevice[][], over: Partial<SpotifyClient> = {}) {
  const c = {
    isConnected: vi.fn(() => true),
    listDevices: vi.fn(async () => deviceLists.shift() ?? []),
    play: vi.fn(async () => undefined),
    pause: vi.fn(async () => undefined),
    findPlaylist: vi.fn(async () => null),
    playlistName: vi.fn(async () => null),
    ...over,
  };
  return c;
}
function deps(c: ReturnType<typeof client>, over: Partial<Parameters<typeof startMusic>[0]> = {}) {
  return {
    client: c,
    settings,
    hostname: 'desktop-todi',
    launchSpotify: vi.fn(),
    sleep: vi.fn(async () => undefined),
    configured: true,
    revoked: false,
    isCurrent: () => true,
    ...over,
  };
}

describe('pickDevice', () => {
  it('picks this PC by hostname, case-insensitively', () => {
    expect(pickDevice([phone, otherPc, pc], 'desktop-todi')).toBe(pc);
  });
  it('falls back to any computer, then the active device', () => {
    expect(pickDevice([phone, otherPc], 'desktop-todi')).toBe(otherPc);
    expect(pickDevice([phone], 'desktop-todi')).toBe(phone);
    expect(pickDevice([{ ...phone, isActive: false }], 'desktop-todi')).toBeNull();
  });
});

describe('startMusic', () => {
  it('plays on this PC', async () => {
    const c = client([[phone, pc]]);
    expect(await startMusic(deps(c))).toEqual({ started: true, playlistName: 'Binaural Focus' });
    expect(c.play).toHaveBeenCalledWith('pc', PLAYLIST);
  });

  it('falls back to the active device', async () => {
    const c = client([[phone]]);
    await startMusic(deps(c));
    expect(c.play).toHaveBeenCalledWith('phone', PLAYLIST);
  });

  it('launches Spotify and plays once the device appears on the 3rd poll', async () => {
    const c = client([[], [], [], [pc]]);
    const d = deps(c);
    expect(await startMusic(d)).toMatchObject({ started: true });
    expect(d.launchSpotify).toHaveBeenCalledTimes(1);
    expect(d.sleep).toHaveBeenCalledTimes(3);
    expect(d.sleep).toHaveBeenCalledWith(1000);
  });

  it('gives up after 15 seconds without a device', async () => {
    const c = client([]);
    const d = deps(c);
    expect(await startMusic(d)).toEqual({ started: false, reason: 'no-device' });
    expect(d.sleep).toHaveBeenCalledTimes(15);
    expect(c.listDevices).toHaveBeenCalledTimes(16);
    expect(c.play).not.toHaveBeenCalled();
  });

  it('music off → disabled with no client calls', async () => {
    const c = client([[pc]]);
    expect(await startMusic(deps(c, { settings: { ...settings, musicEnabled: false } }))).toEqual({ started: false, reason: 'disabled' });
    expect(c.listDevices).not.toHaveBeenCalled();
  });

  it('never connected or disconnected on purpose → not-connected (quiet)', async () => {
    const c = client([[pc]], { isConnected: vi.fn(() => false) });
    expect(await startMusic(deps(c))).toEqual({ started: false, reason: 'not-connected' });
  });

  it('login revoked by Spotify → reconnect', async () => {
    const c = client([[pc]], { isConnected: vi.fn(() => false) });
    expect(await startMusic(deps(c, { revoked: true }))).toEqual({ started: false, reason: 'reconnect' });
  });

  it('does not launch Spotify for a check-in that is already closed', async () => {
    const c = client([[]]);
    const d = deps(c, { isCurrent: () => false });
    expect(await startMusic(d)).toEqual({ started: false, reason: 'cancelled' });
    expect(d.launchSpotify).not.toHaveBeenCalled();
  });

  it('does not play if the check-in closed while waiting for Spotify', async () => {
    let current = true;
    const c = client([[], [], [pc]]);
    const d = deps(c, {
      isCurrent: () => current,
      sleep: vi.fn(async () => {
        current = false;
      }),
    });
    expect(await startMusic(d)).toEqual({ started: false, reason: 'cancelled' });
    expect(c.play).not.toHaveBeenCalled();
  });

  it('no playlist chosen → no-playlist', async () => {
    const c = client([[pc]]);
    expect(await startMusic(deps(c, { settings: { ...settings, spotifyPlaylistUri: null } }))).toEqual({ started: false, reason: 'no-playlist' });
  });

  it('premium error → reason premium, no throw', async () => {
    const c = client([[pc]], {
      play: vi.fn(async () => {
        throw new SpotifyError('premium');
      }),
    });
    expect(await startMusic(deps(c))).toEqual({ started: false, reason: 'premium' });
  });

  it('unexpected errors become unknown, never thrown', async () => {
    const c = client([], {
      listDevices: vi.fn(async () => {
        throw new Error('boom');
      }),
    });
    expect(await startMusic(deps(c))).toEqual({ started: false, reason: 'unknown' });
  });

  it('not configured → not-configured', async () => {
    const c = client([[pc]]);
    expect(await startMusic(deps(c, { configured: false }))).toEqual({ started: false, reason: 'not-configured' });
  });
});
