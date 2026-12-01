import { DEFAULT_SETTINGS, getSettings, type CheckinTrigger, type Settings } from '@todi/core';
import { app, Menu, nativeImage, powerMonitor, Tray } from 'electron';
import path from 'node:path';
import { bus } from './bus';
import { getEnvironment } from './environment';
import { registerAuthIpc, registerCheckinIpc } from './ipc';
import { createScheduler } from './scheduler';
import { ensureSignedIn, getDb, signOut } from './supabase';
import { buildTrayMenu } from './tray';
import { focusCheckinWindow, setQuitting, showCheckinWindow, showMainWindow } from './windows';

let tray: Tray | null = null;
const trayState = { paused: false, signedIn: false };
let settings: Settings = { ...DEFAULT_SETTINGS };
let currentTrigger: CheckinTrigger = 'manual';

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
  try {
    settings = await getSettings(getDb());
  } catch {
    // keep the last known settings
  }
}

const scheduler = createScheduler({
  now: () => new Date(),
  getEnvironment,
  getSettings: async () => settings,
  ensureSignedIn,
  openCheckin: (trigger) => {
    currentTrigger = trigger;
    showCheckinWindow(trigger, () => scheduler.onClosed());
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
  bus.on('todi:signed-in', () => {
    setTrayState({ signedIn: true });
    void loadSettings().then(() => scheduler.handle('tick'));
  });
  bus.on('todi:sign-out', () => {
    void signOut().finally(() => {
      setTrayState({ signedIn: false });
      void ensureSignedIn();
    });
  });

  void app.whenReady().then(async () => {
    if (app.isPackaged) app.setLoginItemSettings({ openAtLogin: true, args: ['--from-login'] });
    tray = new Tray(nativeImage.createFromPath(path.join(__dirname, '..', '..', 'assets', 'tray.png')));
    tray.setToolTip('Todi');
    tray.on('click', () => showMainWindow());
    registerAuthIpc();
    registerCheckinIpc({
      scheduler,
      currentTrigger: () => currentTrigger,
      onSettings: (s) => (settings = s),
      isPaused: () => {
        const until = scheduler.state().pausedUntil;
        return until !== null && until.getTime() > Date.now();
      },
    });
    refreshTray();

    const fromLogin = process.argv.includes('--from-login');
    if (!fromLogin) showMainWindow();

    const signedIn = await ensureSignedIn();
    setTrayState({ signedIn });
    if (signedIn) await loadSettings();

    powerMonitor.on('unlock-screen', () => void scheduler.handle('unlock'));
    powerMonitor.on('resume', () => void scheduler.handle('resume'));
    setInterval(() => void scheduler.handle('tick'), 60_000);
    if (fromLogin) void scheduler.handle('login');
  });
}
