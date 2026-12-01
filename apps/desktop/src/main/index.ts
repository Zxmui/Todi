import { app, Menu, nativeImage, Tray } from 'electron';
import path from 'node:path';
import { registerAuthIpc } from './ipc';
import { ensureSignedIn, signOut } from './supabase';
import { bus } from './bus';
import { buildTrayMenu } from './tray';
import { setQuitting, showMainWindow } from './windows';

let tray: Tray | null = null;
const state = { paused: false, signedIn: false };

export function refreshTray(): void {
  tray?.setContextMenu(
    Menu.buildFromTemplate(
      buildTrayMenu(state, {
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

export function setTrayState(patch: Partial<typeof state>): void {
  Object.assign(state, patch);
  refreshTray();
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.setAppUserModelId('app.todi.desktop');
  app.on('second-instance', () => showMainWindow());
  app.on('window-all-closed', () => {
    /* stay in the tray */
  });
  app.on('before-quit', () => setQuitting());
  bus.on('todi:signed-in', () => setTrayState({ signedIn: true }));
  bus.on('todi:sign-out', () => {
    void signOut().finally(() => {
      setTrayState({ signedIn: false });
      void ensureSignedIn();
    });
  });

  void app.whenReady().then(() => {
    if (app.isPackaged) app.setLoginItemSettings({ openAtLogin: true, args: ['--from-login'] });
    const icon = nativeImage.createFromPath(path.join(__dirname, '..', '..', 'assets', 'tray.png'));
    tray = new Tray(icon);
    tray.setToolTip('Todi');
    tray.on('click', () => showMainWindow());
    registerAuthIpc();
    refreshTray();
    void ensureSignedIn().then((ok) => setTrayState({ signedIn: ok }));
    const fromLogin = process.argv.includes('--from-login');
    if (!fromLogin) showMainWindow();
    bus.emit('todi:ready', { fromLogin });
  });
}
