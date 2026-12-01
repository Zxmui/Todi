import { detectCrisis, TodiDataError, type CheckinTrigger } from '@todi/core';
import type { SaveResult } from '../preload/api';

const MESSAGES: Record<TodiDataError['kind'], string> = {
  offline: "Couldn't save — check your connection. Your words are still here.",
  auth: 'Please sign in again — your words are still here.',
  invalid: 'Please write something before saving.',
  unknown: 'Something went wrong saving — your words are still here.',
};

export interface SaveDeps {
  trigger: CheckinTrigger;
  save(input: { trigger: CheckinTrigger; text: string; musicStarted: boolean }): Promise<unknown>;
  onSaved(at: Date): void;
  onAuthError(): void;
  now(): Date;
  musicStarted(): boolean;
}

/** Saves a check-in. Crisis detection is local, so it applies whether or not the save worked. */
export async function handleSave(text: string, deps: SaveDeps): Promise<SaveResult> {
  const crisis = detectCrisis(text);
  try {
    await deps.save({ trigger: deps.trigger, text, musicStarted: deps.musicStarted() });
    deps.onSaved(deps.now());
    return { ok: true, crisis };
  } catch (e) {
    const kind = e instanceof TodiDataError ? e.kind : 'unknown';
    if (kind === 'auth') deps.onAuthError();
    return { ok: false, crisis, message: MESSAGES[kind] };
  }
}
