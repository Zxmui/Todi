import type { Checkin, Settings } from '@todi/core';

export type SaveResult = { ok: true; crisis: boolean } | { ok: false; message: string };

/** The only bridge between Todi's pages and the main process. */
export interface TodiApi {
  signIn(email: string, password: string): Promise<{ ok: true } | { ok: false; message: string }>;
  checkinContext(): Promise<{ trigger: string }>;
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
}
