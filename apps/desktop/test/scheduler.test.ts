import { DEFAULT_SETTINGS, type Environment } from '@todi/core';
import { describe, expect, it, vi } from 'vitest';
import { createScheduler } from '../src/main/scheduler';

function setup(opts: { signedIn?: boolean; env?: Environment } = {}) {
  let now = new Date('2026-12-01T09:00:00Z');
  const env: Environment = opts.env ?? { idleSeconds: 0, fullscreen: false };
  const deps = {
    now: () => now,
    getEnvironment: vi.fn(async () => env),
    getSettings: vi.fn(async () => DEFAULT_SETTINGS),
    ensureSignedIn: vi.fn(async (_prompt: boolean) => opts.signedIn ?? true),
    openCheckin: vi.fn(),
    focusCheckin: vi.fn(),
  };
  const s = createScheduler(deps);
  const advance = (minutes: number) => (now = new Date(now.getTime() + minutes * 60_000));
  return { s, deps, env, advance, at: () => now };
}

describe('createScheduler', () => {
  it('login opens once', async () => {
    const { s, deps } = setup();
    await s.handle('login');
    expect(deps.openCheckin).toHaveBeenCalledTimes(1);
    expect(deps.openCheckin).toHaveBeenCalledWith('login');
    expect(s.state().windowOpen).toBe(true);
  });

  it('unlock and resume within 1 s open one window', async () => {
    const { s, deps } = setup();
    await Promise.all([s.handle('unlock'), s.handle('resume'), s.handle('tick')]);
    expect(deps.openCheckin).toHaveBeenCalledTimes(1);
  });

  it('resume while fullscreen then tick after fullscreen ends opens resume', async () => {
    const { s, deps, env, advance } = setup({ env: { idleSeconds: 0, fullscreen: true } });
    await s.handle('resume');
    expect(deps.openCheckin).not.toHaveBeenCalled();
    expect(s.state().pending).toBe('resume');
    env.fullscreen = false;
    advance(1);
    await s.handle('tick');
    expect(deps.openCheckin).toHaveBeenCalledWith('resume');
    expect(s.state().pending).toBeNull();
  });

  it('snooze then tick at +29 min skips, +30 min opens', async () => {
    const { s, deps, advance } = setup();
    await s.handle('login');
    s.snooze();
    expect(s.state().windowOpen).toBe(false);
    advance(29);
    await s.handle('tick');
    expect(deps.openCheckin).toHaveBeenCalledTimes(1);
    advance(1);
    await s.handle('tick');
    expect(deps.openCheckin).toHaveBeenCalledTimes(2);
    expect(deps.openCheckin).toHaveBeenLastCalledWith('login');
  });

  it('ensureSignedIn false → openCheckin not called, kept pending', async () => {
    const { s, deps } = setup({ signedIn: false });
    await s.handle('login');
    expect(deps.openCheckin).not.toHaveBeenCalled();
    expect(s.state().pending).toBe('login');
  });

  it('a blocked check-in asks for sign-in once, not every tick', async () => {
    const { s, deps, advance } = setup({ signedIn: false });
    await s.handle('login');
    for (let i = 0; i < 5; i++) {
      advance(1);
      await s.handle('tick');
    }
    const prompts = deps.ensureSignedIn.mock.calls.filter((c) => c[0] === true).length;
    expect(prompts).toBe(1);
    expect(deps.openCheckin).not.toHaveBeenCalled();
  });

  it('opens the blocked check-in once signed in, without prompting again', async () => {
    const { s, deps, advance } = setup({ signedIn: false });
    await s.handle('login');
    deps.ensureSignedIn.mockResolvedValue(true);
    advance(1);
    await s.handle('tick');
    expect(deps.openCheckin).toHaveBeenCalledWith('login');
  });

  it('does not ask for sign-in when nothing is due', async () => {
    const { s, deps } = setup({ signedIn: false });
    await s.handle('tick');
    expect(deps.ensureSignedIn).not.toHaveBeenCalled();
  });

  it('onSaved resets the interval clock', async () => {
    const { s, deps, advance, at } = setup();
    await s.handle('login');
    s.onSaved(at());
    s.onClosed();
    advance(179);
    await s.handle('tick');
    expect(deps.openCheckin).toHaveBeenCalledTimes(1);
    advance(1);
    await s.handle('tick');
    expect(deps.openCheckin).toHaveBeenLastCalledWith('interval');
  });

  it('closing a check-in without saving does not reopen it a minute later', async () => {
    const { s, deps, advance } = setup();
    advance(181);
    await s.handle('tick');
    expect(deps.openCheckin).toHaveBeenCalledTimes(1);
    s.onClosed();
    for (let i = 0; i < 5; i++) {
      advance(1);
      await s.handle('tick');
    }
    expect(deps.openCheckin).toHaveBeenCalledTimes(1);
    advance(180);
    await s.handle('tick');
    expect(deps.openCheckin).toHaveBeenCalledTimes(2);
  });

  it('closing after a snooze is not a dismissal', async () => {
    const { s, deps, advance } = setup();
    await s.handle('login');
    s.snooze();
    s.onClosed();
    advance(30);
    await s.handle('tick');
    expect(deps.openCheckin).toHaveBeenCalledTimes(2);
  });

  it('manual while the window is open focuses it', async () => {
    const { s, deps } = setup();
    await s.handle('login');
    await s.handle('manual');
    expect(deps.openCheckin).toHaveBeenCalledTimes(1);
    expect(deps.focusCheckin).toHaveBeenCalled();
  });

  it('pause until resume blocks ticks; resume re-enables', async () => {
    const { s, deps, advance } = setup();
    s.pause(null);
    advance(500);
    await s.handle('tick');
    expect(deps.openCheckin).not.toHaveBeenCalled();
    s.resume();
    await s.handle('tick');
    expect(deps.openCheckin).toHaveBeenCalledWith('interval');
  });

  it('a failing environment probe still lets manual open and treats others as not fullscreen', async () => {
    const { s, deps } = setup();
    deps.getEnvironment.mockRejectedValue(new Error('probe failed'));
    await s.handle('unlock');
    expect(deps.openCheckin).toHaveBeenCalledWith('unlock');
  });
});
