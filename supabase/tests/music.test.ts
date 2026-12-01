import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { asUser, createUsers, pool } from './helpers';

let A = '';
let B = '';
const PLAYLIST = 'spotify:playlist:37i9dQZF1DX8NTLI2TtZa6';

beforeAll(async () => {
  [A, B] = (await createUsers(2)) as [string, string];
  await asUser(A, 'insert into settings default values');
});
afterAll(async () => {
  await pool.end();
});

describe('music settings', () => {
  it('music defaults on and playlist empty', async () => {
    const r = await asUser(A, 'select music_enabled, spotify_playlist_uri, spotify_playlist_name from settings');
    expect(r.rows[0]).toEqual({ music_enabled: true, spotify_playlist_uri: null, spotify_playlist_name: null });
  });

  it('valid playlist uri accepted', async () => {
    const r = await asUser(A, `update settings set spotify_playlist_uri = $1, spotify_playlist_name = 'Focus'`, [PLAYLIST]);
    expect(r.rowCount).toBe(1);
  });

  it('album uri rejected', async () => {
    await expect(asUser(A, `update settings set spotify_playlist_uri = 'spotify:album:1A2GTWGtFfWp7KSQTwWOyo'`)).rejects.toMatchObject({ code: '23514' });
  });

  it('201-char name rejected, 200 accepted', async () => {
    await expect(asUser(A, 'update settings set spotify_playlist_name = $1', ['x'.repeat(201)])).rejects.toMatchObject({ code: '23514' });
    expect((await asUser(A, 'update settings set spotify_playlist_name = $1', ['x'.repeat(200)])).rowCount).toBe(1);
  });

  it('other user still sees no settings', async () => {
    expect((await asUser(B, 'select * from settings')).rowCount).toBe(0);
  });
});

describe('checkins.music_started', () => {
  it('defaults false and can be set true', async () => {
    await asUser(A, `insert into checkins (trigger, text) values ('login', 'no music')`);
    await asUser(A, `insert into checkins (trigger, text, music_started) values ('login', 'with music', true)`);
    const r = await asUser(A, 'select text, music_started from checkins order by created_at');
    expect(r.rows).toEqual([
      { text: 'no music', music_started: false },
      { text: 'with music', music_started: true },
    ]);
  });
});
