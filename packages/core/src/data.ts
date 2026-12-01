import type { SupabaseClient } from '@supabase/supabase-js';
import { parsePlaylistLink } from './spotify-link.js';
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

export async function saveCheckin(
  db: SupabaseClient,
  input: { trigger: CheckinTrigger; text: string; musicStarted?: boolean },
): Promise<Checkin> {
  const text = input.text.trim();
  if (text.length === 0) throw new TodiDataError('invalid', 'Check-in text is empty');
  if (text.length > CHECKIN_MAX_LENGTH) throw new TodiDataError('invalid', `Check-in text is over ${CHECKIN_MAX_LENGTH} characters`);
  const row = await run<CheckinRow>(
    db.from('checkins').insert({ trigger: input.trigger, text, music_started: input.musicStarted ?? false }).select('id, created_at, trigger, text').single(),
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

interface SettingsRow {
  checkin_interval_minutes: number;
  music_enabled: boolean;
  spotify_playlist_uri: string | null;
  spotify_playlist_name: string | null;
}
const SETTINGS_COLUMNS = 'checkin_interval_minutes, music_enabled, spotify_playlist_uri, spotify_playlist_name';
const toSettings = (r: SettingsRow): Settings => ({
  checkinIntervalMinutes: r.checkin_interval_minutes,
  musicEnabled: r.music_enabled,
  spotifyPlaylistUri: r.spotify_playlist_uri,
  spotifyPlaylistName: r.spotify_playlist_name,
});

export async function getSettings(db: SupabaseClient): Promise<Settings> {
  const row = await run<SettingsRow>(db.from('settings').select(SETTINGS_COLUMNS).maybeSingle());
  return row ? toSettings(row) : { ...DEFAULT_SETTINGS };
}

export async function updateSettings(db: SupabaseClient, patch: Partial<Settings>): Promise<Settings> {
  const values: Record<string, unknown> = { updated_at: new Date().toISOString() };
  const interval = patch.checkinIntervalMinutes;
  if (interval !== undefined) {
    if (!Number.isInteger(interval) || interval < 30 || interval > 1440) {
      throw new TodiDataError('invalid', 'Check-in interval must be 30–1440 minutes');
    }
    values.checkin_interval_minutes = interval;
  }
  if (patch.musicEnabled !== undefined) values.music_enabled = patch.musicEnabled;
  if (patch.spotifyPlaylistUri !== undefined) {
    const uri = patch.spotifyPlaylistUri === null ? null : parsePlaylistLink(patch.spotifyPlaylistUri);
    if (patch.spotifyPlaylistUri !== null && uri === null) throw new TodiDataError('invalid', 'Not a Spotify playlist link');
    values.spotify_playlist_uri = uri;
  }
  if (patch.spotifyPlaylistName !== undefined) values.spotify_playlist_name = patch.spotifyPlaylistName?.slice(0, 200) ?? null;
  const row = await run<SettingsRow>(db.from('settings').upsert(values, { onConflict: 'user_id' }).select(SETTINGS_COLUMNS).single());
  return row ? toSettings(row) : { ...DEFAULT_SETTINGS };
}
