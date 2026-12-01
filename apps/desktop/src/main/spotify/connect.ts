import type { Settings } from '@todi/core';
import { randomBytes } from 'node:crypto';
import type { TokenStore } from './client';
import { buildAuthorizeUrl, createPkcePair } from './pkce';
import type { waitForRedirect as WaitForRedirect } from './redirect-listener';
import { SPOTIFY_PORT, SpotifyError, type SpotifyTokens } from './types';

export const CONNECT_TIMEOUT_MS = 5 * 60_000;
export const DEFAULT_PLAYLIST_QUERY = 'binaural beats focus';

export interface ConnectDeps {
  clientId: string;
  openUrl(url: string): void;
  waitForRedirect: typeof WaitForRedirect;
  exchange(code: string, verifier: string): Promise<SpotifyTokens>;
  tokens: TokenStore;
  settings: Settings;
  findPlaylist(query: string): Promise<{ uri: string; name: string } | null>;
  saveSettings(patch: Partial<Settings>): Promise<void>;
}

const MESSAGES: Partial<Record<SpotifyError['kind'], string>> = {
  denied: "Spotify wasn't connected.",
  timeout: 'Connecting to Spotify timed out — try again.',
  'port-busy': "Another app is using Todi's Spotify sign-in port. Close it and try again.",
};

export async function connectSpotify(
  deps: ConnectDeps,
): Promise<{ ok: true; playlistName: string | null } | { ok: false; message: string }> {
  if (!deps.clientId) return { ok: false, message: "Spotify isn't set up yet." };
  const { verifier, challenge } = createPkcePair();
  const state = randomBytes(32).toString('base64url');
  try {
    const waiting = deps.waitForRedirect({ port: SPOTIFY_PORT, state, timeoutMs: CONNECT_TIMEOUT_MS });
    deps.openUrl(buildAuthorizeUrl(deps.clientId, challenge, state));
    const code = await waiting;
    deps.tokens.set(await deps.exchange(code, verifier));
  } catch (e) {
    const kind = e instanceof SpotifyError ? e.kind : 'unknown';
    return { ok: false, message: MESSAGES[kind] ?? "Couldn't connect to Spotify — try again." };
  }
  if (deps.settings.spotifyPlaylistUri) return { ok: true, playlistName: deps.settings.spotifyPlaylistName };
  try {
    const found = await deps.findPlaylist(DEFAULT_PLAYLIST_QUERY);
    if (!found) return { ok: true, playlistName: null };
    await deps.saveSettings({ spotifyPlaylistUri: found.uri, spotifyPlaylistName: found.name });
    return { ok: true, playlistName: found.name };
  } catch {
    // Connected; the playlist can be picked later in settings.
    return { ok: true, playlistName: null };
  }
}
