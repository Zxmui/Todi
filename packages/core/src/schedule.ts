import type { CheckinTrigger, Settings } from './types.js';

/** `tick` fires every 60 seconds; the rest are real-world triggers. */
export type ScheduleEvent = CheckinTrigger | 'tick';

export interface ScheduleState {
  startedAt: Date;
  lastSavedAt: Date | null;
  /** When a check-in was last closed without saving ("not now"). */
  lastDismissedAt: Date | null;
  snoozedUntil: Date | null;
  pausedUntil: Date | null;
  windowOpen: boolean;
  pending: CheckinTrigger | null;
}

export interface Environment {
  idleSeconds: number;
  fullscreen: boolean;
}

export type Decision =
  | { action: 'open'; trigger: CheckinTrigger }
  | { action: 'defer'; trigger: CheckinTrigger }
  | { action: 'skip' };

export const RECENT_SAVE_MINUTES = 30;
export const IDLE_DEFER_SECONDS = 600;
export const SNOOZE_MINUTES = 30;

const MINUTE = 60_000;
const SKIP: Decision = { action: 'skip' };
const after = (d: Date | null, now: Date) => d !== null && d.getTime() > now.getTime();
/** The most recent time the owner dealt with a check-in (saved or dismissed). */
const lastHandled = (s: ScheduleState): Date | null => {
  const times = [s.lastSavedAt, s.lastDismissedAt].filter((d): d is Date => d !== null);
  return times.length ? new Date(Math.max(...times.map((d) => d.getTime()))) : null;
};

export function decide(
  state: ScheduleState,
  event: ScheduleEvent,
  env: Environment,
  now: Date,
  settings: Settings,
): Decision {
  if (event === 'manual') return state.windowOpen ? SKIP : { action: 'open', trigger: 'manual' };
  if (state.windowOpen) return SKIP;
  if (after(state.pausedUntil, now)) return SKIP;

  if (event === 'login' || event === 'unlock' || event === 'resume') {
    const handled = lastHandled(state);
    if (handled) {
      const since = now.getTime() - handled.getTime();
      if (since >= 0 && since < RECENT_SAVE_MINUTES * MINUTE) return SKIP;
    }
    if (after(state.snoozedUntil, now) || env.fullscreen) return { action: 'defer', trigger: event };
    return { action: 'open', trigger: event };
  }

  // 'tick' (and a direct 'interval' event) check whether something is due.
  if (after(state.snoozedUntil, now)) return SKIP;
  let candidate: CheckinTrigger | null = state.pending;
  if (!candidate) {
    const since = now.getTime() - (lastHandled(state) ?? state.startedAt).getTime();
    if (since >= settings.checkinIntervalMinutes * MINUTE) candidate = 'interval';
  }
  if (!candidate) return SKIP;
  if (env.fullscreen) return SKIP;
  if (candidate === 'interval' && env.idleSeconds >= IDLE_DEFER_SECONDS) return SKIP;
  return { action: 'open', trigger: candidate };
}
