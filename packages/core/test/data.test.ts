import { describe, expect, it } from 'vitest';
import { getSettings, listCheckins, saveCheckin, TodiDataError, updateSettings } from '../src/index.js';
import { fakeDb } from './fake-db.js';

const row = { id: 'c1', created_at: '2026-12-01T12:00:00Z', trigger: 'login', text: 'hello' };

describe('saveCheckin', () => {
  it('trims and inserts {trigger, text} and maps the row', async () => {
    const { db, calls } = fakeDb({ data: row, status: 201 });
    const saved = await saveCheckin(db, { trigger: 'login', text: '  hello \n' });
    expect(calls[0]).toEqual({ method: 'from', args: ['checkins'] });
    expect(calls.find((c) => c.method === 'insert')?.args[0]).toEqual({ trigger: 'login', text: 'hello' });
    expect(saved).toEqual({ id: 'c1', createdAt: '2026-12-01T12:00:00Z', trigger: 'login', text: 'hello' });
  });

  it('rejects blank with invalid and makes no call', async () => {
    const { db, calls } = fakeDb({ data: row });
    await expect(saveCheckin(db, { trigger: 'manual', text: '  \n ' })).rejects.toMatchObject({ kind: 'invalid' });
    expect(calls).toHaveLength(0);
  });

  it('rejects text over 20000 chars with invalid', async () => {
    const { db } = fakeDb({ data: row });
    await expect(saveCheckin(db, { trigger: 'manual', text: 'x'.repeat(20001) })).rejects.toMatchObject({ kind: 'invalid' });
  });

  it('maps a thrown fetch failure to offline', async () => {
    const { db } = fakeDb({ throws: new TypeError('fetch failed') });
    const err = await saveCheckin(db, { trigger: 'manual', text: 'hi' }).catch((e) => e);
    expect(err).toBeInstanceOf(TodiDataError);
    expect(err.kind).toBe('offline');
  });

  it('maps a status-0 network error to offline', async () => {
    const { db } = fakeDb({ error: { message: 'TypeError: fetch failed', code: '' }, status: 0 });
    await expect(saveCheckin(db, { trigger: 'manual', text: 'hi' })).rejects.toMatchObject({ kind: 'offline' });
  });

  it('maps 401 to auth', async () => {
    const { db } = fakeDb({ error: { message: 'JWT expired', code: 'PGRST301' }, status: 401 });
    await expect(saveCheckin(db, { trigger: 'manual', text: 'hi' })).rejects.toMatchObject({ kind: 'auth' });
  });

  it('maps other errors to unknown', async () => {
    const { db } = fakeDb({ error: { message: 'boom', code: 'XX000' }, status: 500 });
    await expect(saveCheckin(db, { trigger: 'manual', text: 'hi' })).rejects.toMatchObject({ kind: 'unknown' });
  });
});

describe('listCheckins', () => {
  it('returns newest first with the given limit', async () => {
    const { db, calls } = fakeDb({ data: [row] });
    const list = await listCheckins(db, 5);
    expect(calls.find((c) => c.method === 'order')?.args).toEqual(['created_at', { ascending: false }]);
    expect(calls.find((c) => c.method === 'limit')?.args).toEqual([5]);
    expect(list).toEqual([{ id: 'c1', createdAt: '2026-12-01T12:00:00Z', trigger: 'login', text: 'hello' }]);
  });
});

describe('settings', () => {
  it('getSettings returns defaults when no row', async () => {
    const { db } = fakeDb({ data: null });
    expect(await getSettings(db)).toEqual({ checkinIntervalMinutes: 180 });
  });

  it('getSettings maps the stored interval', async () => {
    const { db } = fakeDb({ data: { checkin_interval_minutes: 60 } });
    expect(await getSettings(db)).toEqual({ checkinIntervalMinutes: 60 });
  });

  it('updateSettings rejects 29 with invalid', async () => {
    const { db, calls } = fakeDb({ data: null });
    await expect(updateSettings(db, { checkinIntervalMinutes: 29 })).rejects.toMatchObject({ kind: 'invalid' });
    expect(calls).toHaveLength(0);
  });

  it('updateSettings upserts and returns the saved settings', async () => {
    const { db, calls } = fakeDb({ data: { checkin_interval_minutes: 120 } });
    expect(await updateSettings(db, { checkinIntervalMinutes: 120 })).toEqual({ checkinIntervalMinutes: 120 });
    expect(calls.find((c) => c.method === 'upsert')?.args[0]).toMatchObject({ checkin_interval_minutes: 120 });
  });
});
