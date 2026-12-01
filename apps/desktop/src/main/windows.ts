import { BrowserWindow } from 'electron';
import { CHECKIN_WINDOW, MAIN_WINDOW, SIGNIN_WINDOW } from './window-options';
import path from 'node:path';

const RENDERER = path.join(__dirname, '..', 'renderer');
const PRELOAD = path.join(__dirname, '..', 'preload', 'index.js');
const ICON = path.join(__dirname, '..', '..', 'assets', 'icon.png');

let mainWindow: BrowserWindow | null = null;
let quitting = false;

export function setQuitting(): void {
  quitting = true;
}

export function secureWindow(opts: Electron.BrowserWindowConstructorOptions, page: string, query?: Record<string, string>): BrowserWindow {
  const win = new BrowserWindow({
    show: false,
    icon: ICON,
    autoHideMenuBar: true,
    ...opts,
    webPreferences: { preload: PRELOAD, contextIsolation: true, nodeIntegration: false, sandbox: true },
  });
  win.setMenuBarVisibility(false);
  // Never navigate away or open new windows from Todi's own pages.
  win.webContents.on('will-navigate', (e) => e.preventDefault());
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  void win.loadFile(path.join(RENDERER, page), { query });
  win.once('ready-to-show', () => win.show());
  return win;
}

export function showMainWindow(): BrowserWindow {
  if (mainWindow && !mainWindow.isDestroyed()) {
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.show();
    mainWindow.focus();
    return mainWindow;
  }
  mainWindow = secureWindow(MAIN_WINDOW, 'main.html');
  // Closing hides to the tray; Todi keeps running.
  mainWindow.on('close', (e) => {
    if (!quitting) {
      e.preventDefault();
      mainWindow?.hide();
    }
  });
  return mainWindow;
}

let signInWindow: BrowserWindow | null = null;

export function showSignInWindow(): BrowserWindow {
  if (signInWindow && !signInWindow.isDestroyed()) {
    signInWindow.show();
    signInWindow.moveTop();
    signInWindow.focus();
    return signInWindow;
  }
  signInWindow = secureWindow(SIGNIN_WINDOW, 'signin.html');
  signInWindow.once('ready-to-show', () => signInWindow?.moveTop());
  return signInWindow;
}

export function closeSignInWindow(): void {
  if (signInWindow && !signInWindow.isDestroyed()) signInWindow.close();
  signInWindow = null;
}

let checkinWindow: BrowserWindow | null = null;

export function showCheckinWindow(trigger: string, onClosed: () => void): BrowserWindow {
  if (checkinWindow && !checkinWindow.isDestroyed()) {
    checkinWindow.focus();
    return checkinWindow;
  }
  checkinWindow = secureWindow(
    CHECKIN_WINDOW,
    'checkin.html',
    { trigger },
  );
  checkinWindow.on('closed', () => {
    checkinWindow = null;
    onClosed();
  });
  return checkinWindow;
}

/** Sends to the check-in window once its page has loaded (no-op if it's gone). */
export function sendToCheckinWindow(channel: string, payload: unknown): void {
  const win = checkinWindow;
  if (!win || win.isDestroyed()) return;
  const wc = win.webContents;
  if (wc.isLoading()) wc.once('did-finish-load', () => !win.isDestroyed() && wc.send(channel, payload));
  else wc.send(channel, payload);
}

export function focusCheckinWindow(): void {
  if (checkinWindow && !checkinWindow.isDestroyed()) {
    checkinWindow.show();
    checkinWindow.focus();
  }
}

export function closeCheckinWindow(): void {
  if (checkinWindow && !checkinWindow.isDestroyed()) checkinWindow.close();
}

export function getMainWindow(): BrowserWindow | null {
  return mainWindow && !mainWindow.isDestroyed() ? mainWindow : null;
}

