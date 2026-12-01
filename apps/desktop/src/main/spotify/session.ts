import type { MusicState } from '../../preload/api';
import type { MusicResult } from './music';

const QUIET = new Set(['disabled', 'not-configured', 'no-playlist']);

/** Music for the open check-in: started in the background, never awaited by the window. */
export function createMusicSession(deps: { start(): Promise<MusicResult>; send(state: MusicState): void }) {
  let started = false;
  let generation = 0;
  return {
    onCheckinOpened(): void {
      started = false;
      const mine = ++generation;
      void deps.start().then(
        (r) => {
          if (mine !== generation) return;
          started = r.started;
          deps.send(r.started ? { state: 'playing', name: r.playlistName } : QUIET.has(r.reason) ? { state: 'off' } : { state: 'failed' });
        },
        () => {
          if (mine === generation) deps.send({ state: 'failed' });
        },
      );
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
