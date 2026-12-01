import {
  CRISIS_MESSAGE,
  getSettings,
  listCheckins,
  saveCheckin,
  TodiDataError,
  updateSettings,
  type CheckinTrigger,
  type Settings,
} from '@todi/core';
import { ipcMain, shell } from 'electron';
import { bus } from './bus';
import { handleSave } from './save-checkin';
import type { Scheduler } from './scheduler';
import { getDb, signIn } from './supabase';
import { closeCheckinWindow, closeSignInWindow, showSignInWindow } from './windows';

const SETTINGS_MESSAGES: Record<TodiDataError['kind'], string> = {
  offline: "Couldn't save — check your connection.",
  auth: 'Please sign in again.',
  invalid: 'Choose between 30 and 1440 minutes.',
  unknown: 'Something went wrong saving settings.',
};

export function registerAuthIpc(): void {
  ipcMain.handle('todi:sign-in', async (_e, email: unknown, password: unknown) => {
    if (typeof email !== 'string' || typeof password !== 'string') return { ok: false, message: 'Wrong email or password.' };
    const res = await signIn(email, password);
    if (res.ok) closeSignInWindow(); // tray state follows watchAuth()
    return res;
  });
}

export function registerCheckinIpc(deps: {
  scheduler: Scheduler;
  currentTrigger(): CheckinTrigger;
  onSettings(s: Settings): void;
  isPaused(): boolean;
  musicStarted(): boolean;
}): void {
  ipcMain.handle('todi:save-checkin', async (_e, text: unknown) => {
    if (typeof text !== 'string') return { ok: false, crisis: false, message: 'Please write something before saving.' };
    return handleSave(text, {
      trigger: deps.currentTrigger(),
      save: (input) => saveCheckin(getDb(), input),
      onSaved: (at) => deps.scheduler.onSaved(at),
      onAuthError: () => showSignInWindow(),
      now: () => new Date(),
      musicStarted: () => deps.musicStarted(),
    });
  });

  ipcMain.on('todi:snooze', () => {
    deps.scheduler.snooze();
    closeCheckinWindow();
  });
  ipcMain.on('todi:close-checkin', () => closeCheckinWindow());
  ipcMain.on('todi:open-helpline', () => void shell.openExternal(CRISIS_MESSAGE.url));
  ipcMain.on('todi:check-in-now', () => bus.emit('todi:check-in-now'));
  ipcMain.on('todi:pause', (_e, minutes: unknown) => bus.emit('todi:pause', typeof minutes === 'number' ? minutes : null));
  ipcMain.on('todi:resume', () => bus.emit('todi:resume'));
  ipcMain.handle('todi:pause-state', () => ({ paused: deps.isPaused() }));

  ipcMain.handle('todi:list-checkins', () => listCheckins(getDb(), 20));
  ipcMain.handle('todi:get-settings', () => getSettings(getDb()));
  ipcMain.handle('todi:update-settings', async (_e, patch: unknown) => {
    const minutes = (patch as { checkinIntervalMinutes?: unknown } | null)?.checkinIntervalMinutes;
    if (typeof minutes !== 'number') return { ok: false, message: 'Choose between 30 and 1440 minutes.' };
    try {
      const settings = await updateSettings(getDb(), { checkinIntervalMinutes: minutes });
      deps.onSettings(settings);
      return { ok: true, settings };
    } catch (e) {
      const kind = e instanceof TodiDataError ? e.kind : 'unknown';
      return { ok: false, message: SETTINGS_MESSAGES[kind] };
    }
  });
}
