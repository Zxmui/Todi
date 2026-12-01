import { getSettings, type CheckinTrigger } from '@todi/core';
import { app, Menu, nativeImage, powerMonitor, Tray } from 'electron';
import path from 'node:path';
import { bus } from './bus';
import { getEnvironment } from './environment';
import { registerAuthIpc, registerCheckinIpc } from './ipc';
import { shouldRegisterLoginItem } from './login-item';
import { createScheduler } from './scheduler';
import { createSettingsCache } from './settings-cache';
import { setUpSpotify } from './spotify';
import { ensureSignedIn, getDb, signOut, watchAuth } from './supabase';
import { buildTrayMenu } from './tray';
import { focusCheckinWindow, setQuitting, showCheckinWindow, showMainWindow } from './windows';

let tray: Tray | null = null;
const trayState = { paused: false, signedIn: false };
const settingsCache = createSettingsCache(() => getSettings(getDb()));
let currentTrigger: CheckinTrigger = 'manual';
let music: ReturnType<typeof setUpSpotify> | null = null;

function refreshTray(): void {
  tray?.setContextMenu(
    Menu.buildFromTemplate(
      buildTrayMenu(trayState, {
        checkInNow: () => bus.emit('todi:check-in-now'),
        openTodi: () => showMainWindow(),
        pause: (minutes) => bus.emit('todi:pause', minutes),
        resume: () => bus.emit('todi:resume'),
        signOut: () => bus.emit('todi:sign-out'),
        quit: () => {
          setQuitting();
          app.quit();
        },
      }),
    ),
  );
}

function setTrayState(patch: Partial<typeof trayState>): void {
  Object.assign(trayState, patch);
  refreshTray();
}

async function loadSettings(): Promise<void> {
  await settingsCache.fresh();
}

const scheduler = createScheduler({
  now: () => new Date(),
  getEnvironment,
  getSettings: async () => settingsCache.current(),
  ensureSignedIn,
  openCheckin: (trigger) => {
    currentTrigger = trigger;
    showCheckinWindow(trigger, () => {
      music?.onCheckinClosed();
      scheduler.onClosed();
    });
    music?.onCheckinOpened();
  },
  focusCheckin: () => focusCheckinWindow(),
});

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.setAppUserModelId('app.todi.desktop');
  app.on('second-instance', () => showMainWindow());
  app.on('window-all-closed', () => {
    /* stay in the tray */
  });
  app.on('before-quit', () => setQuitting());

  bus.on('todi:check-in-now', () => void scheduler.handle('manual'));
  bus.on('todi:pause', (minutes: number | null) => {
    scheduler.pause(minutes);
    setTrayState({ paused: true });
    if (minutes !== null) {
      setTimeout(() => {
        const until = scheduler.state().pausedUntil;
        if (!until || until.getTime() <= Date.now()) setTrayState({ paused: false });
      }, minutes * 60_000 + 1000);
    }
  });
  bus.on('todi:resume', () => {
    scheduler.resume();
    setTrayState({ paused: false });
  });
  bus.on('todi:auth', (signedIn: boolean) => {
    const wasSignedIn = trayState.signedIn;
    setTrayState({ signedIn });
    // Just signed in: load settings and open anything that was waiting.
    if (signedIn && !wasSignedIn) void loadSettings().then(() => scheduler.handle('tick'));
  });
  bus.on('todi:sign-out', () => {
    void signOut().finally(() => {
      setTrayState({ signedIn: false });
      void ensureSignedIn(true);
    });
  });

  void app.whenReady().then(async () => {
    const loginArgs = ['--from-login'];
    if (shouldRegisterLoginItem(app.isPackaged, app.getLoginItemSettings({ args: loginArgs }))) {
      app.setLoginItemSettings({ openAtLogin: true, args: loginArgs });
    }
    tray = new Tray(nativeImage.createFromPath(path.join(__dirname, '..', '..', 'assets', 'tray.png')));
    tray.setToolTip('Todi');
    tray.on('click', () => showMainWindow());
    registerAuthIpc();
    watchAuth();
    registerCheckinIpc({
      scheduler,
      currentTrigger: () => currentTrigger,
      onSettings: (s) => settingsCache.set(s),
      musicStarted: () => music?.musicStarted() ?? false,
      isPaused: () => {
        const until = scheduler.state().pausedUntil;
        return until !== null && until.getTime() > Date.now();
      },
    });
    music = setUpSpotify({ freshSettings: () => settingsCache.fresh(), onSettings: (s) => settingsCache.set(s) });
    refreshTray();

    const fromLogin = process.argv.includes('--from-login');
    if (!fromLogin) showMainWindow();

    const signedIn = await ensureSignedIn(true);
    setTrayState({ signedIn });
    if (signedIn) await loadSettings();

    powerMonitor.on('unlock-screen', () => void scheduler.handle('unlock'));
    powerMonitor.on('resume', () => void scheduler.handle('resume'));
    setInterval(() => void scheduler.handle('tick'), 60_000);
    if (fromLogin) void scheduler.handle('login');
  });
}
