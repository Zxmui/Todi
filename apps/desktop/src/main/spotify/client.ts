import { refreshTokens } from './pkce';
import { SpotifyError, type SpotifyTokens } from './types';

export interface TokenStore {
  get(): SpotifyTokens | null;
  set(t: SpotifyTokens): void;
  clear(): void;
}

export interface SpotifyDevice {
  id: string;
  name: string;
  type: string;
  isActive: boolean;
}

export interface SpotifyClient {
  isConnected(): boolean;
  listDevices(): Promise<SpotifyDevice[]>;
  play(deviceId: string, contextUri: string): Promise<void>;
  pause(): Promise<void>;
  findPlaylist(query: string): Promise<{ uri: string; name: string } | null>;
  playlistName(uri: string): Promise<string | null>;
}

const API = 'https://api.spotify.com/v1';
const REQUEST_TIMEOUT_MS = 10_000;

interface ApiError { error?: { reason?: string; message?: string } }

export function createSpotifyClient(deps: { fetch: typeof fetch; clientId: string; tokens: TokenStore; now(): number }): SpotifyClient {
  async function refresh(current: SpotifyTokens): Promise<SpotifyTokens> {
    try {
      const next = await refreshTokens(deps.fetch, deps.clientId, current.refreshToken, deps.now);
      deps.tokens.set(next);
      return next;
    } catch (e) {
      if (e instanceof SpotifyError && e.kind === 'reconnect') deps.tokens.clear();
      throw e;
    }
  }

  async function accessToken(): Promise<SpotifyTokens> {
    const t = deps.tokens.get();
    if (!t) throw new SpotifyError('reconnect', 'Spotify is not connected');
    return t.expiresAt <= deps.now() ? refresh(t) : t;
  }

  async function send(path: string, init: { method?: string; body?: unknown } = {}): Promise<Response> {
    const doFetch = async (t: SpotifyTokens) => {
      try {
        return await deps.fetch(`${API}${path}`, {
          method: init.method ?? 'GET',
          signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
          headers: { authorization: `Bearer ${t.accessToken}`, ...(init.body ? { 'content-type': 'application/json' } : {}) },
          ...(init.body ? { body: JSON.stringify(init.body) } : {}),
        });
      } catch (e) {
        throw new SpotifyError('offline', e instanceof Error ? e.message : String(e));
      }
    };
    let t = await accessToken();
    let res = await doFetch(t);
    if (res.status === 401) {
      t = await refresh(t);
      res = await doFetch(t);
      if (res.status === 401) throw new SpotifyError('reconnect', 'Spotify rejected the sign-in');
    }
    return res;
  }

  async function check(res: Response): Promise<void> {
    if (res.ok) return;
    const body = (await res.json().catch(() => ({}))) as ApiError;
    const reason = body.error?.reason;
    if (res.status === 403 && reason === 'PREMIUM_REQUIRED') throw new SpotifyError('premium', 'Spotify Premium is required');
    if (res.status === 404 && reason === 'NO_ACTIVE_DEVICE') throw new SpotifyError('no-device', 'No Spotify device');
    throw new SpotifyError('unknown', body.error?.message ?? `Spotify request failed (${res.status})`);
  }

  return {
    isConnected: () => deps.tokens.get() !== null,

    async listDevices() {
      const res = await send('/me/player/devices');
      await check(res);
      const body = (await res.json()) as { devices?: Array<{ id: string | null; name: string; type: string; is_active: boolean }> };
      return (body.devices ?? [])
        .filter((d): d is { id: string; name: string; type: string; is_active: boolean } => typeof d.id === 'string')
        .map((d) => ({ id: d.id, name: d.name, type: d.type, isActive: d.is_active }));
    },

    async play(deviceId, contextUri) {
      const res = await send(`/me/player/play?${new URLSearchParams({ device_id: deviceId })}`, { method: 'PUT', body: { context_uri: contextUri } });
      await check(res);
    },

    async pause() {
      await check(await send('/me/player/pause', { method: 'PUT' }));
    },

    async findPlaylist(query) {
      const res = await send(`/search?${new URLSearchParams({ q: query, type: 'playlist', limit: '10' })}`);
      await check(res);
      const body = (await res.json()) as { playlists?: { items?: Array<{ uri: string; name: string; owner?: { id?: string } } | null> } };
      const hit = (body.playlists?.items ?? []).find((p) => p && p.owner?.id !== 'spotify');
      return hit ? { uri: hit.uri, name: hit.name } : null;
    },

    async playlistName(uri) {
      const id = uri.split(':').pop() ?? '';
      const res = await send(`/playlists/${encodeURIComponent(id)}?fields=name`);
      if (res.status === 404 || res.status === 403) return null;
      await check(res);
      return ((await res.json()) as { name?: string }).name ?? null;
    },
  };
}
