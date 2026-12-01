import type { BrowserWindowConstructorOptions } from 'electron';

export const MAIN_WINDOW: BrowserWindowConstructorOptions = { width: 520, height: 640, title: 'Todi' };

export const CHECKIN_WINDOW: BrowserWindowConstructorOptions = {
  width: 420,
  height: 360,
  resizable: false,
  minimizable: false,
  maximizable: false,
  alwaysOnTop: true,
  center: true,
  title: 'Quick check-in',
};

export const SIGNIN_WINDOW: BrowserWindowConstructorOptions = {
  width: 380,
  height: 360,
  resizable: false,
  // The check-in window is always on top; sign-in must be too, or it can open hidden behind it.
  alwaysOnTop: true,
  center: true,
  title: 'Sign in to Todi',
};
