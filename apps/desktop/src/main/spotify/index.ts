import { getDb } from '../supabase';
import { parsePlaylistLink, updateSettings, type Settings } from '@todi/core';
import { app, ipcMain, safeStorage, shell } from 'electron';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import config from '../../../todi.config.json';
import { createSecureStorage } from '../session';
import { sendToCheckinWindow } from '../windows';
import { createSpotifyClient, type TokenStore } from './client';
import { connectSpotify } from './connect';
import { startMusic } from './music';
import { exchangeCode } from './pkce';
import { waitForRedirect } from './redirect-listener';
import { createMusicSession } from './session';
import type { SpotifyTokens } from './types';

const clientId: string = (config as { spotifyClientId?: string }).spotifyClientId ?? '';

function createTokenStore(): TokenStore {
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
    clear: () => storage.removeItem('tokens'),
  };
}

/** Wires Spotify into the app. Call once after `app` is ready. */
export function setUpSpotify(deps: { getSettings(): Settings; onSettings(s: Settings): void }) {
  const tokens = createTokenStore();
  const client = createSpotifyClient({ fetch: (...a) => fetch(...a), clientId, tokens, now: () => Date.now() });
  let needsReconnect = false;

  const session = createMusicSession({
    start: async () => {
      const hadLogin = client.isConnected();
      const r = await startMusic({
        client,
        settings: deps.getSettings(),
        hostname: os.hostname(),
        launchSpotify: () => void shell.openExternal('spotify:').catch(() => undefined),
        sleep: (ms) => new Promise((res) => setTimeout(res, ms)),
        configured: clientId !== '',
      });
      if (!r.started && r.reason === 'reconnect' && hadLogin) needsReconnect = true;
      return r;
    },
    send: (s) => sendToCheckinWindow('todi:music-state', s),
  });

  async function saveSettings(patch: Partial<Settings>): Promise<Settings> {
    const s = await updateSettings(getDb(), patch);
    deps.onSettings(s);
    return s;
  }

  ipcMain.handle('todi:spotify-status', () => {
    const s = deps.getSettings();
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
      settings: deps.getSettings(),
      findPlaylist: (q) => client.findPlaylist(q),
      saveSettings: async (patch) => void (await saveSettings(patch)),
    });
    if (res.ok) needsReconnect = false;
    return res;
  });

  ipcMain.handle('todi:spotify-disconnect', () => {
    tokens.clear();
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
    if (typeof on !== 'boolean') return;
    await saveSettings({ musicEnabled: on }).catch(() => undefined);
  });

  ipcMain.on('todi:music-stop', () => void session.stop(() => client.pause()));

  return session;
}
