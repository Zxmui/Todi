import {
  decide,
  SNOOZE_MINUTES,
  type CheckinTrigger,
  type Environment,
  type ScheduleEvent,
  type ScheduleState,
  type Settings,
} from '@todi/core';

export interface SchedulerDeps {
  now(): Date;
  getEnvironment(): Promise<Environment>;
  getSettings(): Promise<Settings>;
  /** Resolves true when signed in; when not, opens sign-in only if `prompt`. */
  ensureSignedIn(prompt: boolean): Promise<boolean>;
  openCheckin(trigger: CheckinTrigger): void;
  focusCheckin(): void;
}

export interface Scheduler {
  handle(event: ScheduleEvent): Promise<void>;
  onSaved(at: Date): void;
  onClosed(): void;
  snooze(): void;
  pause(minutes: number | null): void;
  resume(): void;
  state(): ScheduleState;
}

const FOREVER = new Date(8.64e15);
const SAFE_ENV: Environment = { idleSeconds: 0, fullscreen: false };

export function createScheduler(deps: SchedulerDeps): Scheduler {
  const st: ScheduleState = {
    startedAt: deps.now(),
    lastSavedAt: null,
    lastDismissedAt: null,
    snoozedUntil: null,
    pausedUntil: null,
    windowOpen: false,
    pending: null,
  };
  // Events are handled one at a time so a burst (unlock + resume + tick) opens one window.
  let queue: Promise<void> = Promise.resolve();
  let openTrigger: CheckinTrigger | null = null;
  // Whether the open window was saved or snoozed; closing it otherwise is a dismissal.
  let handledSinceOpen = false;
  // Ask for sign-in once per blocked check-in, not on every tick.
  let signInPrompted = false;

  async function process(event: ScheduleEvent): Promise<void> {
    const env = await deps.getEnvironment().catch(() => SAFE_ENV);
    const settings = await deps.getSettings();
    const now = deps.now();
    const d = decide(st, event, env, now, settings);
    if (d.action === 'skip') {
      if (event === 'manual' && st.windowOpen) deps.focusCheckin();
      return;
    }
    if (d.action === 'defer') {
      st.pending = d.trigger;
      return;
    }
    const prompt = event !== 'tick' || !signInPrompted;
    if (!(await deps.ensureSignedIn(prompt))) {
      if (prompt) signInPrompted = true;
      st.pending = d.trigger;
      return;
    }
    signInPrompted = false;
    st.pending = null;
    if (st.snoozedUntil && st.snoozedUntil.getTime() <= now.getTime()) st.snoozedUntil = null;
    st.windowOpen = true;
    openTrigger = d.trigger;
    handledSinceOpen = false;
    deps.openCheckin(d.trigger);
  }

  return {
    handle(event) {
      queue = queue.then(() => process(event)).catch(() => undefined);
      return queue;
    },
    onSaved(at) {
      handledSinceOpen = true;
      st.lastSavedAt = at;
      st.pending = null;
      st.snoozedUntil = null;
    },
    onClosed() {
      if (st.windowOpen && !handledSinceOpen) {
        st.lastDismissedAt = deps.now();
        st.pending = null;
      }
      st.windowOpen = false;
    },
    snooze() {
      // Bring back the check-in that was open once the snooze ends.
      handledSinceOpen = true;
      st.pending = openTrigger ?? 'interval';
      st.snoozedUntil = new Date(deps.now().getTime() + SNOOZE_MINUTES * 60_000);
      st.windowOpen = false;
    },
    pause(minutes) {
      st.pausedUntil = minutes === null ? FOREVER : new Date(deps.now().getTime() + minutes * 60_000);
    },
    resume() {
      st.pausedUntil = null;
    },
    state: () => ({ ...st }),
  };
}
