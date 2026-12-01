import { describe, expect, it } from 'vitest';
import { createSpotifyClient, type TokenStore } from '../src/main/spotify/client';
import type { SpotifyTokens } from '../src/main/spotify/types';

type Reply = { status: number; body?: unknown };
function scripted(replies: Reply[]) {
  const calls: Array<{ url: string; method: string; headers: Record<string, string>; body?: string }> = [];
  const fn = (async (url: string, init: RequestInit = {}) => {
    calls.push({ url, method: init.method ?? 'GET', headers: (init.headers ?? {}) as Record<string, string>, body: init.body as string | undefined });
    const r = replies.shift();
    if (!r) throw new Error(`unexpected call ${url}`);
    return new Response(r.body === undefined ? null : JSON.stringify(r.body), { status: r.status });
  }) as unknown as typeof fetch;
  return { fn, calls };
}
function store(initial: SpotifyTokens | null) {
  let t = initial;
  const s: TokenStore & { cleared: boolean } = {
    cleared: false,
    get: () => t,
    set: (n) => (t = n),
    clear: () => {
      t = null;
      s.cleared = true;
    },
  };
  return s;
}
const fresh = (): SpotifyTokens => ({ accessToken: 'AT', refreshToken: 'RT', expiresAt: 10_000_000 });
const now = () => 1_000_000;
const tokenOk = (access = 'AT2', refresh?: string) => ({ status: 200, body: { access_token: access, expires_in: 3600, ...(refresh ? { refresh_token: refresh } : {}) } });

describe('createSpotifyClient', () => {
  it('listDevices maps fields and sends the bearer token', async () => {
    const f = scripted([{ status: 200, body: { devices: [{ id: 'd1', name: 'DESKTOP-1', type: 'Computer', is_active: false }] } }]);
    const c = createSpotifyClient({ fetch: f.fn, clientId: 'cid', tokens: store(fresh()), now });
    expect(await c.listDevices()).toEqual([{ id: 'd1', name: 'DESKTOP-1', type: 'Computer', isActive: false }]);
    expect(f.calls[0]!.url).toBe('https://api.spotify.com/v1/me/player/devices');
    expect(f.calls[0]!.headers.authorization).toBe('Bearer AT');
  });

  it('expired token refreshes before the call and stores the new tokens', async () => {
    const s = store({ ...fresh(), expiresAt: 0 });
    const f = scripted([tokenOk('AT2', 'RT2'), { status: 200, body: { devices: [] } }]);
    await createSpotifyClient({ fetch: f.fn, clientId: 'cid', tokens: s, now }).listDevices();
    expect(f.calls[0]!.url).toBe('https://accounts.spotify.com/api/token');
    expect(f.calls[1]!.headers.authorization).toBe('Bearer AT2');
    expect(s.get()).toMatchObject({ accessToken: 'AT2', refreshToken: 'RT2' });
  });

  it('401 refreshes once and retries', async () => {
    const f = scripted([{ status: 401, body: { error: { status: 401 } } }, tokenOk(), { status: 200, body: { devices: [] } }]);
    expect(await createSpotifyClient({ fetch: f.fn, clientId: 'cid', tokens: store(fresh()), now }).listDevices()).toEqual([]);
    expect(f.calls).toHaveLength(3);
  });

  it('second 401 after refresh → reconnect', async () => {
    const f = scripted([{ status: 401 }, tokenOk(), { status: 401 }]);
    await expect(createSpotifyClient({ fetch: f.fn, clientId: 'cid', tokens: store(fresh()), now }).listDevices()).rejects.toMatchObject({ kind: 'reconnect' });
    expect(f.calls).toHaveLength(3);
  });

  it('invalid_grant clears tokens and reports reconnect', async () => {
    const s = store({ ...fresh(), expiresAt: 0 });
    const f = scripted([{ status: 400, body: { error: 'invalid_grant' } }]);
    await expect(createSpotifyClient({ fetch: f.fn, clientId: 'cid', tokens: s, now }).listDevices()).rejects.toMatchObject({ kind: 'reconnect' });
    expect(s.cleared).toBe(true);
    expect(s.get()).toBeNull();
  });

  it('403 PREMIUM_REQUIRED → premium', async () => {
    const f = scripted([{ status: 403, body: { error: { status: 403, message: 'Premium required', reason: 'PREMIUM_REQUIRED' } } }]);
    await expect(createSpotifyClient({ fetch: f.fn, clientId: 'cid', tokens: store(fresh()), now }).play('d1', 'spotify:playlist:X')).rejects.toMatchObject({ kind: 'premium' });
  });

  it('404 NO_ACTIVE_DEVICE → no-device', async () => {
    const f = scripted([{ status: 404, body: { error: { status: 404, reason: 'NO_ACTIVE_DEVICE' } } }]);
    await expect(createSpotifyClient({ fetch: f.fn, clientId: 'cid', tokens: store(fresh()), now }).play('d1', 'spotify:playlist:X')).rejects.toMatchObject({ kind: 'no-device' });
  });

  it('play sends device_id and context_uri', async () => {
    const f = scripted([{ status: 204 }]);
    await createSpotifyClient({ fetch: f.fn, clientId: 'cid', tokens: store(fresh()), now }).play('dev 1', 'spotify:playlist:37i9dQZF1DX8NTLI2TtZa6');
    expect(f.calls[0]!.method).toBe('PUT');
    expect(f.calls[0]!.url).toBe('https://api.spotify.com/v1/me/player/play?device_id=dev+1');
    expect(JSON.parse(f.calls[0]!.body!)).toEqual({ context_uri: 'spotify:playlist:37i9dQZF1DX8NTLI2TtZa6' });
  });

  it('every request has a timeout signal', async () => {
    const seen: Array<AbortSignal | null | undefined> = [];
    const fn = (async (_url: string, init: RequestInit = {}) => {
      seen.push(init.signal);
      return new Response(JSON.stringify({ devices: [] }), { status: 200 });
    }) as unknown as typeof fetch;
    await createSpotifyClient({ fetch: fn, clientId: 'cid', tokens: store(fresh()), now }).listDevices();
    expect(seen[0]).toBeInstanceOf(AbortSignal);
  });

  it('pause calls the pause endpoint', async () => {
    const f = scripted([{ status: 204 }]);
    await createSpotifyClient({ fetch: f.fn, clientId: 'cid', tokens: store(fresh()), now }).pause();
    expect(f.calls[0]).toMatchObject({ method: 'PUT', url: 'https://api.spotify.com/v1/me/player/pause' });
  });

  it('findPlaylist skips Spotify-owned and null items', async () => {
    const f = scripted([
      {
        status: 200,
        body: {
          playlists: {
            items: [
              null,
              { uri: 'spotify:playlist:37i9dQZF1DX8NTLI2TtZa6', name: 'Spotify Focus', owner: { id: 'spotify' } },
              { uri: 'spotify:playlist:1111111111111111111111', name: 'Binaural Focus', owner: { id: 'someone' } },
            ],
          },
        },
      },
    ]);
    const c = createSpotifyClient({ fetch: f.fn, clientId: 'cid', tokens: store(fresh()), now });
    expect(await c.findPlaylist('binaural beats focus')).toEqual({ uri: 'spotify:playlist:1111111111111111111111', name: 'Binaural Focus' });
    const u = new URL(f.calls[0]!.url);
    expect(u.pathname).toBe('/v1/search');
    expect(Object.fromEntries(u.searchParams)).toEqual({ q: 'binaural beats focus', type: 'playlist', limit: '10' });
  });

  it('playlistName returns the name, or null on 404', async () => {
    const ok = scripted([{ status: 200, body: { name: 'My Mix' } }]);
    expect(await createSpotifyClient({ fetch: ok.fn, clientId: 'cid', tokens: store(fresh()), now }).playlistName('spotify:playlist:1111111111111111111111')).toBe('My Mix');
    expect(ok.calls[0]!.url).toBe('https://api.spotify.com/v1/playlists/1111111111111111111111?fields=name');
    const missing = scripted([{ status: 404, body: { error: { status: 404 } } }]);
    expect(await createSpotifyClient({ fetch: missing.fn, clientId: 'cid', tokens: store(fresh()), now }).playlistName('spotify:playlist:1111111111111111111111')).toBeNull();
  });

  it('no tokens → reconnect without calling fetch', async () => {
    const f = scripted([]);
    const c = createSpotifyClient({ fetch: f.fn, clientId: 'cid', tokens: store(null), now });
    expect(c.isConnected()).toBe(false);
    await expect(c.listDevices()).rejects.toMatchObject({ kind: 'reconnect' });
    expect(f.calls).toHaveLength(0);
  });

  it('network failure → offline', async () => {
    const fn = (async () => {
      throw new TypeError('fetch failed');
    }) as unknown as typeof fetch;
    await expect(createSpotifyClient({ fetch: fn, clientId: 'cid', tokens: store(fresh()), now }).listDevices()).rejects.toMatchObject({ kind: 'offline' });
  });
});
