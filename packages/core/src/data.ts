import type { SupabaseClient } from '@supabase/supabase-js';
import { CHECKIN_MAX_LENGTH, DEFAULT_SETTINGS, type Checkin, type CheckinTrigger, type Settings } from './types.js';

export type TodiDataErrorKind = 'offline' | 'auth' | 'invalid' | 'unknown';

export class TodiDataError extends Error {
  constructor(
    readonly kind: TodiDataErrorKind,
    message: string,
  ) {
    super(message);
    this.name = 'TodiDataError';
  }
}

interface PgError { message?: string; code?: string }
interface PgResponse<T> { data: T | null; error: PgError | null; status: number }

async function run<T>(query: PromiseLike<PgResponse<T>>): Promise<T | null> {
  let res: PgResponse<T>;
  try {
    res = await query;
  } catch (e) {
    throw new TodiDataError('offline', e instanceof Error ? e.message : String(e));
  }
  if (!res.error) return res.data;
  const message = res.error.message ?? 'Unknown error';
  if (res.status === 0) throw new TodiDataError('offline', message);
  if (res.status === 401 || res.status === 403 || res.error.code === 'PGRST301') throw new TodiDataError('auth', message);
  throw new TodiDataError('unknown', message);
}

interface CheckinRow { id: string; created_at: string; trigger: CheckinTrigger; text: string }
const toCheckin = (r: CheckinRow): Checkin => ({ id: r.id, createdAt: r.created_at, trigger: r.trigger, text: r.text });

export async function saveCheckin(db: SupabaseClient, input: { trigger: CheckinTrigger; text: string }): Promise<Checkin> {
  const text = input.text.trim();
  if (text.length === 0) throw new TodiDataError('invalid', 'Check-in text is empty');
  if (text.length > CHECKIN_MAX_LENGTH) throw new TodiDataError('invalid', `Check-in text is over ${CHECKIN_MAX_LENGTH} characters`);
  const row = await run<CheckinRow>(
    db.from('checkins').insert({ trigger: input.trigger, text }).select('id, created_at, trigger, text').single(),
  );
  if (!row) throw new TodiDataError('unknown', 'No row returned');
  return toCheckin(row);
}

export async function listCheckins(db: SupabaseClient, limit = 20): Promise<Checkin[]> {
  const rows = await run<CheckinRow[]>(
    db.from('checkins').select('id, created_at, trigger, text').order('created_at', { ascending: false }).limit(limit),
  );
  return (rows ?? []).map(toCheckin);
}

interface SettingsRow { checkin_interval_minutes: number }

export async function getSettings(db: SupabaseClient): Promise<Settings> {
  const row = await run<SettingsRow>(db.from('settings').select('checkin_interval_minutes').maybeSingle());
  return row ? { checkinIntervalMinutes: row.checkin_interval_minutes } : { ...DEFAULT_SETTINGS };
}

export async function updateSettings(db: SupabaseClient, patch: Partial<Settings>): Promise<Settings> {
  const interval = patch.checkinIntervalMinutes;
  if (interval !== undefined && (!Number.isInteger(interval) || interval < 30 || interval > 1440)) {
    throw new TodiDataError('invalid', 'Check-in interval must be 30–1440 minutes');
  }
  const values: Record<string, unknown> = { updated_at: new Date().toISOString() };
  if (interval !== undefined) values.checkin_interval_minutes = interval;
  const row = await run<SettingsRow>(
    db.from('settings').upsert(values, { onConflict: 'user_id' }).select('checkin_interval_minutes').single(),
  );
  return row ? { checkinIntervalMinutes: row.checkin_interval_minutes } : { ...DEFAULT_SETTINGS };
}
