import type { Checkin, Settings } from '@todi/core';

export type MusicState = { state: 'playing'; name: string } | { state: 'failed' } | { state: 'off' };

export interface SpotifyStatus {
  configured: boolean;
  connected: boolean;
  needsReconnect: boolean;
  playlistName: string | null;
  musicEnabled: boolean;
}

export type SaveResult = { ok: true; crisis: boolean } | { ok: false; crisis: boolean; message: string };

/** The only bridge between Todi's pages and the main process. */
export interface TodiApi {
  signIn(email: string, password: string): Promise<{ ok: true } | { ok: false; message: string }>;
  saveCheckin(text: string): Promise<SaveResult>;
  snooze(): void;
  close(): void;
  openHelpline(): void;
  checkInNow(): void;
  listCheckins(): Promise<Checkin[]>;
  getSettings(): Promise<Settings>;
  updateSettings(patch: Partial<Settings>): Promise<{ ok: true; settings: Settings } | { ok: false; message: string }>;
  pause(minutes: number | null): void;
  resume(): void;
  pauseState(): Promise<{ paused: boolean }>;
  spotifyStatus(): Promise<SpotifyStatus>;
  connectSpotify(): Promise<{ ok: true; playlistName: string | null } | { ok: false; message: string }>;
  disconnectSpotify(): Promise<void>;
  setPlaylistLink(link: string): Promise<{ ok: true; name: string } | { ok: false; message: string }>;
  setMusicEnabled(on: boolean): Promise<{ ok: true } | { ok: false; message: string }>;
  stopMusic(): void;
  onMusicState(cb: (s: MusicState) => void): void;
}
