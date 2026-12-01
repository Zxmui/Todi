import { TodiDataError } from '@todi/core';
import { describe, expect, it, vi } from 'vitest';
import { handleSave } from '../src/main/save-checkin';

const at = new Date('2026-12-01T12:00:00Z');
function deps(save: () => Promise<unknown>) {
  return { trigger: 'login' as const, save: vi.fn(save), onSaved: vi.fn(), onAuthError: vi.fn(), now: () => at, musicStarted: () => false };
}

describe('handleSave', () => {
  it('saves with the open trigger and reports no crisis', async () => {
    const d = deps(async () => ({}));
    expect(await handleSave('tired but ok', d)).toEqual({ ok: true, crisis: false });
    expect(d.save).toHaveBeenCalledWith({ trigger: 'login', text: 'tired but ok', musicStarted: false });
    expect(d.onSaved).toHaveBeenCalledWith(at);
  });

  it('passes musicStarted to save', async () => {
    const d = { ...deps(async () => ({})), musicStarted: () => true };
    await handleSave('hi', d);
    expect(d.save).toHaveBeenCalledWith({ trigger: 'login', text: 'hi', musicStarted: true });
  });

  it('flags a crisis after a successful save', async () => {
    expect(await handleSave('I want to die', deps(async () => ({})))).toEqual({ ok: true, crisis: true });
  });

  it('still flags a crisis when saving fails offline, keeping the offline message', async () => {
    const d = deps(async () => {
      throw new TodiDataError('offline', 'fetch failed');
    });
    expect(await handleSave('I want to die', d)).toEqual({
      ok: false,
      crisis: true,
      message: "Couldn't save — check your connection. Your words are still here.",
    });
    expect(d.onSaved).not.toHaveBeenCalled();
  });

  it('an auth failure asks for sign-in and keeps the words', async () => {
    const d = deps(async () => {
      throw new TodiDataError('auth', 'JWT expired');
    });
    expect(await handleSave('hello', d)).toEqual({ ok: false, crisis: false, message: 'Please sign in again — your words are still here.' });
    expect(d.onAuthError).toHaveBeenCalled();
  });

  it('an unexpected error maps to the unknown message', async () => {
    const d = deps(async () => {
      throw new Error('boom');
    });
    expect(await handleSave('hello', d)).toEqual({ ok: false, crisis: false, message: 'Something went wrong saving — your words are still here.' });
  });
});
