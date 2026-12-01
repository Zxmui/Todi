import { app, Menu, nativeImage, Tray } from 'electron';
import path from 'node:path';
import { buildTrayMenu } from './tray';
import { setQuitting, showMainWindow } from './windows';

let tray: Tray | null = null;
const state = { paused: false, signedIn: false };

export function refreshTray(): void {
  tray?.setContextMenu(
    Menu.buildFromTemplate(
      buildTrayMenu(state, {
        checkInNow: () => app.emit('todi:check-in-now'),
        openTodi: () => showMainWindow(),
        pause: (minutes) => app.emit('todi:pause', minutes),
        resume: () => app.emit('todi:resume'),
        signOut: () => app.emit('todi:sign-out'),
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

  void app.whenReady().then(() => {
    if (app.isPackaged) app.setLoginItemSettings({ openAtLogin: true, args: ['--from-login'] });
    const icon = nativeImage.createFromPath(path.join(__dirname, '..', '..', 'assets', 'tray.png'));
    tray = new Tray(icon);
    tray.setToolTip('Todi');
    tray.on('click', () => showMainWindow());
    refreshTray();
    const fromLogin = process.argv.includes('--from-login');
    if (!fromLogin) showMainWindow();
    app.emit('todi:ready', { fromLogin });
  });
}
