import type { Settings } from '@todi/core';
import type { SpotifyClient, SpotifyDevice } from './client';
import { SpotifyError, type SpotifyErrorKind } from './types';

export const DEVICE_POLL_MS = 1000;
export const DEVICE_POLLS = 15;

export type MusicResult =
  | { started: true; playlistName: string }
  | { started: false; reason: SpotifyErrorKind | 'disabled' | 'no-playlist' | 'not-connected' | 'cancelled' };

/** This PC's Spotify app first, then any computer, then whatever is playing now. */
export function pickDevice(devices: SpotifyDevice[], hostname: string): SpotifyDevice | null {
  const host = hostname.toLowerCase();
  return (
    devices.find((d) => d.type === 'Computer' && d.name.toLowerCase() === host) ??
    devices.find((d) => d.type === 'Computer') ??
    devices.find((d) => d.isActive) ??
    null
  );
}

export interface StartMusicDeps {
  client: SpotifyClient;
  settings: Settings;
  hostname: string;
  launchSpotify(): void;
  sleep(ms: number): Promise<void>;
  configured: boolean;
  /** True when Spotify itself revoked the login (vs. never connected / disconnected on purpose). */
  revoked: boolean;
  /** False once the check-in this music was for has closed. */
  isCurrent(): boolean;
}

/** Starts the check-in playlist. Never throws: every failure becomes a reason. */
export async function startMusic(deps: StartMusicDeps): Promise<MusicResult> {
  if (!deps.configured) return { started: false, reason: 'not-configured' };
  if (!deps.settings.musicEnabled) return { started: false, reason: 'disabled' };
  if (!deps.client.isConnected()) return { started: false, reason: deps.revoked ? 'reconnect' : 'not-connected' };
  const uri = deps.settings.spotifyPlaylistUri;
  if (!uri) return { started: false, reason: 'no-playlist' };
  try {
    let device = pickDevice(await deps.client.listDevices(), deps.hostname);
    if (!device) {
      if (!deps.isCurrent()) return { started: false, reason: 'cancelled' };
      deps.launchSpotify();
      for (let i = 0; i < DEVICE_POLLS && !device; i++) {
        await deps.sleep(DEVICE_POLL_MS);
        if (!deps.isCurrent()) return { started: false, reason: 'cancelled' };
        device = pickDevice(await deps.client.listDevices(), deps.hostname);
      }
    }
    if (!device) return { started: false, reason: 'no-device' };
    // Never start music for a check-in the owner has already saved, snoozed or closed.
    if (!deps.isCurrent()) return { started: false, reason: 'cancelled' };
    await deps.client.play(device.id, uri);
    return { started: true, playlistName: deps.settings.spotifyPlaylistName ?? 'Your playlist' };
  } catch (e) {
    return { started: false, reason: e instanceof SpotifyError ? e.kind : 'unknown' };
  }
}
