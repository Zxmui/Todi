import {
  CRISIS_MESSAGE,
  detectCrisis,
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
import type { Scheduler } from './scheduler';
import { getDb, signIn } from './supabase';
import { closeCheckinWindow, closeSignInWindow, showSignInWindow } from './windows';

const MESSAGES: Record<TodiDataError['kind'], string> = {
  offline: "Couldn't save — check your connection. Your words are still here.",
  auth: 'Please sign in again — your words are still here.',
  invalid: 'Please write something before saving.',
  unknown: 'Something went wrong saving — your words are still here.',
};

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
    if (res.ok) {
      closeSignInWindow();
      bus.emit('todi:signed-in');
    }
    return res;
  });
}

export function registerCheckinIpc(deps: {
  scheduler: Scheduler;
  currentTrigger(): CheckinTrigger;
  onSettings(s: Settings): void;
  isPaused(): boolean;
}): void {
  ipcMain.handle('todi:save-checkin', async (_e, text: unknown) => {
    if (typeof text !== 'string') return { ok: false, message: MESSAGES.invalid };
    try {
      await saveCheckin(getDb(), { trigger: deps.currentTrigger(), text });
      deps.scheduler.onSaved(new Date());
      return { ok: true, crisis: detectCrisis(text) };
    } catch (e) {
      const kind = e instanceof TodiDataError ? e.kind : 'unknown';
      if (kind === 'auth') showSignInWindow();
      return { ok: false, message: MESSAGES[kind] };
    }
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
