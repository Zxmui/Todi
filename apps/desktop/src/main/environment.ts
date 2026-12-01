import type { Environment } from '@todi/core';
import { powerMonitor, screen } from 'electron';
import { createEnvironmentProbe } from './environment-probe';

let warned = false;

/** Idle time and whether a full-screen app (game, video call, slides) is in front. */
export const getEnvironment: () => Promise<Environment> = createEnvironmentProbe({
  idleSeconds: () => powerMonitor.getSystemIdleTime(),
  activeWindow: async () => {
    try {
      const { activeWindow } = await import('get-windows');
      return await activeWindow({ accessibilityPermission: false, screenRecordingPermission: false });
    } catch (e) {
      if (!warned) {
        warned = true;
        console.warn('Todi: full-screen detection unavailable', e);
      }
      return undefined;
    }
  },
  toDip: (r) => (process.platform === 'win32' ? screen.screenToDipRect(null, r) : r),
  displayFor: (r) => screen.getDisplayMatching(r),
});
