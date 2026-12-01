import type { MenuItemConstructorOptions } from 'electron';

export interface TrayActions {
  checkInNow(): void;
  openTodi(): void;
  pause(minutes: number | null): void;
  resume(): void;
  signOut(): void;
  quit(): void;
}

export function buildTrayMenu(
  state: { paused: boolean; signedIn: boolean },
  actions: TrayActions,
): MenuItemConstructorOptions[] {
  const items: MenuItemConstructorOptions[] = [
    { label: 'Check in now', click: () => actions.checkInNow() },
    { label: 'Open Todi', click: () => actions.openTodi() },
    { type: 'separator' },
  ];
  if (state.paused) {
    items.push({ label: 'Resume Todi', click: () => actions.resume() });
  } else {
    items.push(
      { label: 'Pause for 1 hour', click: () => actions.pause(60) },
      { label: 'Pause until I resume', click: () => actions.pause(null) },
    );
  }
  items.push({ type: 'separator' });
  if (state.signedIn) items.push({ label: 'Sign out', click: () => actions.signOut() });
  items.push({ label: 'Quit Todi', click: () => actions.quit() });
  return items;
}
