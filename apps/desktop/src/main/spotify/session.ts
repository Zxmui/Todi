import type { MusicState } from '../../preload/api';
import type { MusicResult } from './music';

const QUIET = new Set(['disabled', 'not-configured', 'no-playlist', 'not-connected', 'cancelled']);

/** Music for the open check-in: started in the background, never awaited by the window. */
export function createMusicSession(deps: {
  start(isCurrent: () => boolean): Promise<MusicResult>;
  send(state: MusicState): void;
  onStarted?(): void;
}) {
  let started = false;
  let generation = 0;
  return {
    onCheckinOpened(): void {
      started = false;
      const mine = ++generation;
      const isCurrent = () => mine === generation;
      void deps.start(isCurrent).then(
        (r) => {
          if (!isCurrent()) return;
          started = r.started;
          deps.send(r.started ? { state: 'playing', name: r.playlistName } : QUIET.has(r.reason) ? { state: 'off' } : { state: 'failed' });
          if (r.started) deps.onStarted?.();
        },
        () => {
          if (isCurrent()) deps.send({ state: 'failed' });
        },
      );
    },
    /** Saved, snoozed or closed: any music still being started for it is abandoned. */
    onCheckinClosed(): void {
      generation++;
    },
    musicStarted: (): boolean => started,
    async stop(pause: () => Promise<void>): Promise<void> {
      try {
        await pause();
      } catch {
        // Nothing useful to show; the window just hides the line.
      }
    },
  };
}
