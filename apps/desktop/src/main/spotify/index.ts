import { getDb } from '../supabase';
import { parsePlaylistLink, updateSettings, type Settings } from '@todi/core';
import { app, ipcMain, safeStorage, shell } from 'electron';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import config from '../../../todi.config.json';
import { createSecureStorage } from '../session';
import { focusCheckinWindow, sendToCheckinWindow } from '../windows';
import { createSpotifyClient, type TokenStore } from './client';
import { connectSpotify } from './connect';
import { startMusic } from './music';
import { exchangeCode } from './pkce';
import { waitForRedirect } from './redirect-listener';
import { createMusicSession } from './session';
import type { SpotifyTokens } from './types';

const clientId: string = (config as { spotifyClientId?: string }).spotifyClientId ?? '';

function createTokenStore(onRevoked: () => void): TokenStore & { forget(): void } {
  const storage = createSecureStorage({
    isAvailable: () => safeStorage.isEncryptionAvailable(),
    encrypt: (s) => safeStorage.encryptString(s),
    decrypt: (b) => safeStorage.decryptString(b),
    filePath: path.join(app.getPath('userData'), 'spotify.bin'),
    fs,
  });
  return {
    get: () => {
      const raw = storage.getItem('tokens');
      try {
        return raw ? (JSON.parse(raw) as SpotifyTokens) : null;
      } catch {
        return null;
      }
    },
    set: (t) => storage.setItem('tokens', JSON.stringify(t)),
    // Called by the client only when Spotify rejects the login.
    clear: () => {
      storage.removeItem('tokens');
      onRevoked();
    },
    // The owner chose to disconnect.
    forget: () => storage.removeItem('tokens'),
  };
}

/** Wires Spotify into the app. Call once after `app` is ready. */
export function setUpSpotify(deps: { freshSettings(): Promise<Settings>; onSettings(s: Settings): void }) {
  let needsReconnect = false;
  const tokens = createTokenStore(() => (needsReconnect = true));
  const client = createSpotifyClient({ fetch: (...a) => fetch(...a), clientId, tokens, now: () => Date.now() });

  const session = createMusicSession({
    start: async (isCurrent) =>
      startMusic({
        client,
        settings: await deps.freshSettings(),
        hostname: os.hostname(),
        launchSpotify: () => void shell.openExternal('spotify:').catch(() => undefined),
        sleep: (ms) => new Promise((res) => setTimeout(res, ms)),
        configured: clientId !== '',
        revoked: needsReconnect,
        isCurrent,
      }),
    send: (s) => sendToCheckinWindow('todi:music-state', s),
    // Launching Spotify can pull focus away; give it back to the check-in.
    onStarted: () => focusCheckinWindow(),
  });

  async function saveSettings(patch: Partial<Settings>): Promise<Settings> {
    const s = await updateSettings(getDb(), patch);
    deps.onSettings(s);
    return s;
  }

  ipcMain.handle('todi:spotify-status', async () => {
    const s = await deps.freshSettings();
    return {
      configured: clientId !== '',
      connected: client.isConnected(),
      needsReconnect: needsReconnect && !client.isConnected(),
      playlistName: s.spotifyPlaylistName,
      musicEnabled: s.musicEnabled,
    };
  });

  ipcMain.handle('todi:spotify-connect', async () => {
    const res = await connectSpotify({
      clientId,
      openUrl: (url) => void shell.openExternal(url),
      waitForRedirect,
      exchange: (code, verifier) => exchangeCode((...a) => fetch(...a), clientId, code, verifier, () => Date.now()),
      tokens,
      settings: await deps.freshSettings(),
      findPlaylist: (q) => client.findPlaylist(q),
      saveSettings: async (patch) => void (await saveSettings(patch)),
    });
    if (res.ok) needsReconnect = false;
    return res;
  });

  ipcMain.handle('todi:spotify-disconnect', () => {
    tokens.forget();
    needsReconnect = false;
  });

  ipcMain.handle('todi:spotify-playlist', async (_e, link: unknown) => {
    const uri = typeof link === 'string' ? parsePlaylistLink(link) : null;
    if (!uri) return { ok: false, message: "That's not a Spotify playlist link." };
    const name = (await client.playlistName(uri).catch(() => null)) ?? 'Your playlist';
    try {
      await saveSettings({ spotifyPlaylistUri: uri, spotifyPlaylistName: name });
      return { ok: true, name };
    } catch {
      return { ok: false, message: "Couldn't save the playlist — check your connection." };
    }
  });

  ipcMain.handle('todi:music-enabled', async (_e, on: unknown) => {
    if (typeof on !== 'boolean') return { ok: false, message: "Couldn't save that setting." };
    try {
      await saveSettings({ musicEnabled: on });
      return { ok: true };
    } catch {
      return { ok: false, message: "Couldn't save — check your connection and that you're signed in." };
    }
  });

  ipcMain.on('todi:music-stop', () => void session.stop(() => client.pause()));

  return session;
}
