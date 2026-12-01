import type { SupabaseClient } from '@supabase/supabase-js';
import { parsePlaylistLink } from './spotify-link.js';
import { CHECKIN_MAX_LENGTH, DEFAULT_SETTINGS, type Checkin, type CheckinTrigger, type Settings } from './types.js';

export type TodiDataErrorKind = 'offline' | 'auth' | 'invalid' | 'unknown';

export class TodiDataError extends Error {
  constructor(
    readonly kind: TodiDataErrorKind,
    message: string,
    /** Postgres/PostgREST error code, when there is one. */
    readonly code?: string,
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
  throw new TodiDataError('unknown', message, res.error.code);
}

/** Postgres "undefined column": the database hasn't had a newer migration yet. */
const isMissingColumn = (e: unknown) => e instanceof TodiDataError && e.code === '42703';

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
    db.from('checkins').insert({ trigger: input.trigger, text, ...(input.musicStarted ? { music_started: true } : {}) }).select('id, created_at, trigger, text').single(),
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
const BASE_COLUMNS = 'checkin_interval_minutes';
const toSettings = (r: Partial<SettingsRow>): Settings => ({
  checkinIntervalMinutes: r.checkin_interval_minutes ?? DEFAULT_SETTINGS.checkinIntervalMinutes,
  musicEnabled: r.music_enabled ?? DEFAULT_SETTINGS.musicEnabled,
  spotifyPlaylistUri: r.spotify_playlist_uri ?? null,
  spotifyPlaylistName: r.spotify_playlist_name ?? null,
});

/** Runs a settings query; before the music migration, retries with the original columns only. */
async function settingsQuery(query: (columns: string) => PromiseLike<PgResponse<Partial<SettingsRow>>>): Promise<Settings> {
  let row: Partial<SettingsRow> | null;
  try {
    row = await run(query(SETTINGS_COLUMNS));
  } catch (e) {
    if (!isMissingColumn(e)) throw e;
    row = await run(query(BASE_COLUMNS));
  }
  return row ? toSettings(row) : { ...DEFAULT_SETTINGS };
}

export async function getSettings(db: SupabaseClient): Promise<Settings> {
  return settingsQuery((cols) => db.from('settings').select(cols).maybeSingle());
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
  return settingsQuery((cols) => db.from('settings').upsert(values, { onConflict: 'user_id' }).select(cols).single());
}
