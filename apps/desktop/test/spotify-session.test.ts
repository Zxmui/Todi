import { describe, expect, it, vi } from 'vitest';
import type { MusicResult } from '../src/main/spotify/music';
import { createMusicSession } from '../src/main/spotify/session';

const flush = () => new Promise((r) => setTimeout(r, 0));

describe('createMusicSession', () => {
  it('opening a check-in does not wait for music', () => {
    const send = vi.fn();
    const s = createMusicSession({ start: () => new Promise<MusicResult>(() => undefined), send });
    s.onCheckinOpened();
    expect(send).not.toHaveBeenCalled();
    expect(s.musicStarted()).toBe(false);
  });

  it('playing state sent with the playlist name', async () => {
    const send = vi.fn();
    const s = createMusicSession({ start: async () => ({ started: true, playlistName: 'Binaural Focus' }), send });
    s.onCheckinOpened();
    await flush();
    expect(send).toHaveBeenCalledWith({ state: 'playing', name: 'Binaural Focus' });
    expect(s.musicStarted()).toBe(true);
  });

  it.each(['premium', 'no-device', 'offline', 'reconnect', 'unknown'] as const)('%s failure sends failed', async (reason) => {
    const send = vi.fn();
    const s = createMusicSession({ start: async () => ({ started: false, reason }), send });
    s.onCheckinOpened();
    await flush();
    expect(send).toHaveBeenCalledWith({ state: 'failed' });
    expect(s.musicStarted()).toBe(false);
  });

  it('a result for a check-in closed meanwhile sends nothing and does not count as started', async () => {
    let finish!: (r: MusicResult) => void;
    const send = vi.fn();
    const s = createMusicSession({ start: () => new Promise<MusicResult>((r) => (finish = r)), send });
    s.onCheckinOpened();
    s.onCheckinClosed();
    finish({ started: true, playlistName: 'A' });
    await flush();
    expect(send).not.toHaveBeenCalled();
    expect(s.musicStarted()).toBe(false);
  });

  it('isCurrent is false once the check-in closes', () => {
    let isCurrent: (() => boolean) | undefined;
    const s = createMusicSession({
      start: (current) => {
        isCurrent = current;
        return new Promise<MusicResult>(() => undefined);
      },
      send: vi.fn(),
    });
    s.onCheckinOpened();
    expect(isCurrent!()).toBe(true);
    s.onCheckinClosed();
    expect(isCurrent!()).toBe(false);
  });

  it('refocuses the check-in after music starts', async () => {
    const onStarted = vi.fn();
    const s = createMusicSession({ start: async () => ({ started: true, playlistName: 'A' }), send: vi.fn(), onStarted });
    s.onCheckinOpened();
    await flush();
    expect(onStarted).toHaveBeenCalled();
  });

  it.each(['disabled', 'not-configured', 'no-playlist', 'not-connected', 'cancelled'] as const)('%s sends off', async (reason) => {
    const send = vi.fn();
    const s = createMusicSession({ start: async () => ({ started: false, reason }), send });
    s.onCheckinOpened();
    await flush();
    expect(send).toHaveBeenCalledWith({ state: 'off' });
  });

  it('musicStarted resets for the next check-in', async () => {
    const results: MusicResult[] = [{ started: true, playlistName: 'A' }, { started: false, reason: 'no-device' }];
    const s = createMusicSession({ start: async () => results.shift()!, send: vi.fn() });
    s.onCheckinOpened();
    await flush();
    expect(s.musicStarted()).toBe(true);
    s.onCheckinOpened();
    expect(s.musicStarted()).toBe(false);
  });

  it('stop pauses and swallows errors', async () => {
    const s = createMusicSession({ start: async () => ({ started: true, playlistName: 'A' }), send: vi.fn() });
    const pause = vi.fn(async () => {
      throw new Error('offline');
    });
    await expect(s.stop(pause)).resolves.toBeUndefined();
    expect(pause).toHaveBeenCalled();
  });
});
