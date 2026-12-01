import type { Environment } from '@todi/core';
import { powerMonitor, screen } from 'electron';

const IGNORED_OWNERS = /^(todi|electron|explorer|shellexperiencehost|searchhost|startmenuexperiencehost)(\.exe)?$/i;

/** Idle time and whether a full-screen app (game, video call, slides) is in front. */
export async function getEnvironment(): Promise<Environment> {
  const idleSeconds = powerMonitor.getSystemIdleTime();
  let fullscreen = false;
  try {
    const { activeWindow } = await import('get-windows');
    const win = await activeWindow({ accessibilityPermission: false, screenRecordingPermission: false });
    if (win && !IGNORED_OWNERS.test(win.owner.name) && !IGNORED_OWNERS.test(win.owner.path.split(/[\\/]/).pop() ?? '')) {
      const display = screen.getDisplayMatching(win.bounds).bounds;
      fullscreen =
        win.bounds.x <= display.x &&
        win.bounds.y <= display.y &&
        win.bounds.x + win.bounds.width >= display.x + display.width &&
        win.bounds.y + win.bounds.height >= display.y + display.height;
    }
  } catch {
    fullscreen = false;
  }
  return { idleSeconds, fullscreen };
}
