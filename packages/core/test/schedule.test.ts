import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS, decide, type Environment, type ScheduleState } from '../src/index.js';

const now = new Date('2026-12-01T12:00:00Z');
const minsAgo = (m: number) => new Date(now.getTime() - m * 60_000);
const minsFromNow = (m: number) => new Date(now.getTime() + m * 60_000);
const env: Environment = { idleSeconds: 0, fullscreen: false };
const base = (over: Partial<ScheduleState> = {}): ScheduleState => ({
  startedAt: minsAgo(5),
  lastSavedAt: null,
  lastDismissedAt: null,
  snoozedUntil: null,
  pausedUntil: null,
  windowOpen: false,
  pending: null,
  ...over,
});
const settings = DEFAULT_SETTINGS;

describe('decide', () => {
  it('login with no previous save opens', () => {
    expect(decide(base(), 'login', env, now, settings)).toEqual({ action: 'open', trigger: 'login' });
  });

  it('unlock 29 min after a save is skipped', () => {
    expect(decide(base({ lastSavedAt: minsAgo(29) }), 'unlock', env, now, settings)).toEqual({ action: 'skip' });
  });

  it('unlock 31 min after a save opens', () => {
    expect(decide(base({ lastSavedAt: minsAgo(31) }), 'unlock', env, now, settings)).toEqual({ action: 'open', trigger: 'unlock' });
  });

  it('resume while fullscreen defers', () => {
    expect(decide(base(), 'resume', { idleSeconds: 0, fullscreen: true }, now, settings)).toEqual({ action: 'defer', trigger: 'resume' });
  });

  it('tick opens pending once fullscreen ends', () => {
    expect(decide(base({ pending: 'resume' }), 'tick', env, now, settings)).toEqual({ action: 'open', trigger: 'resume' });
  });

  it('tick before 180 min skips', () => {
    expect(decide(base({ lastSavedAt: minsAgo(179) }), 'tick', env, now, settings)).toEqual({ action: 'skip' });
  });

  it('tick at exactly 180 min opens interval', () => {
    expect(decide(base({ lastSavedAt: minsAgo(180) }), 'tick', env, now, settings)).toEqual({ action: 'open', trigger: 'interval' });
  });

  it('tick with no save measures from app start', () => {
    expect(decide(base({ startedAt: minsAgo(180) }), 'tick', env, now, settings)).toEqual({ action: 'open', trigger: 'interval' });
  });

  it('tick at 180 min while idle 600s skips', () => {
    expect(decide(base({ lastSavedAt: minsAgo(180) }), 'tick', { idleSeconds: 600, fullscreen: false }, now, settings)).toEqual({ action: 'skip' });
  });

  it('tick at 180 min while idle 599s opens', () => {
    expect(decide(base({ lastSavedAt: minsAgo(180) }), 'tick', { idleSeconds: 599, fullscreen: false }, now, settings)).toEqual({ action: 'open', trigger: 'interval' });
  });

  it('tick at 180 min while fullscreen skips', () => {
    expect(decide(base({ lastSavedAt: minsAgo(180) }), 'tick', { idleSeconds: 0, fullscreen: true }, now, settings)).toEqual({ action: 'skip' });
  });

  it('tick during snooze skips', () => {
    expect(decide(base({ lastSavedAt: minsAgo(200), snoozedUntil: minsFromNow(5) }), 'tick', env, now, settings)).toEqual({ action: 'skip' });
  });

  it('unlock during snooze defers', () => {
    expect(decide(base({ snoozedUntil: minsFromNow(5) }), 'unlock', env, now, settings)).toEqual({ action: 'defer', trigger: 'unlock' });
  });

  it('paused skips everything except manual', () => {
    const s = base({ pausedUntil: minsFromNow(60), lastSavedAt: minsAgo(500), pending: 'login' });
    for (const e of ['login', 'unlock', 'resume', 'interval', 'tick'] as const) {
      expect(decide(s, e, env, now, settings)).toEqual({ action: 'skip' });
    }
    expect(decide(s, 'manual', env, now, settings)).toEqual({ action: 'open', trigger: 'manual' });
  });

  it('windowOpen skips unlock, tick and manual', () => {
    const s = base({ windowOpen: true, lastSavedAt: minsAgo(500) });
    expect(decide(s, 'unlock', env, now, settings)).toEqual({ action: 'skip' });
    expect(decide(s, 'tick', env, now, settings)).toEqual({ action: 'skip' });
    expect(decide(s, 'manual', env, now, settings)).toEqual({ action: 'skip' });
  });

  it('manual while fullscreen opens', () => {
    expect(decide(base(), 'manual', { idleSeconds: 9999, fullscreen: true }, now, settings)).toEqual({ action: 'open', trigger: 'manual' });
  });

  it('clock moved back: save in the future → unlock opens, tick skips', () => {
    const s = base({ lastSavedAt: minsFromNow(60) });
    expect(decide(s, 'unlock', env, now, settings)).toEqual({ action: 'open', trigger: 'unlock' });
    expect(decide(s, 'tick', env, now, settings)).toEqual({ action: 'skip' });
  });

  it('tick 10 min after a dismissal skips even when the last save is old', () => {
    expect(decide(base({ lastSavedAt: minsAgo(500), lastDismissedAt: minsAgo(10) }), 'tick', env, now, settings)).toEqual({ action: 'skip' });
  });

  it('tick 180 min after a dismissal opens interval', () => {
    expect(decide(base({ lastSavedAt: minsAgo(500), lastDismissedAt: minsAgo(180) }), 'tick', env, now, settings)).toEqual({ action: 'open', trigger: 'interval' });
  });

  it('unlock 10 min after a dismissal is skipped', () => {
    expect(decide(base({ lastDismissedAt: minsAgo(10) }), 'unlock', env, now, settings)).toEqual({ action: 'skip' });
  });

  it('custom interval 60 min: tick at 60 min opens', () => {
    expect(decide(base({ lastSavedAt: minsAgo(60) }), 'tick', env, now, { ...settings, checkinIntervalMinutes: 60 })).toEqual({ action: 'open', trigger: 'interval' });
  });
});
