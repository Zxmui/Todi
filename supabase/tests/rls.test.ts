import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const pool = new pg.Pool({ connectionString: process.env.TODI_TEST_PG });
const A = randomUUID();
const B = randomUUID();

async function asRole(role: 'authenticated' | 'anon', sub: string | null, sql: string, params: unknown[] = []) {
  const c = await pool.connect();
  try {
    await c.query('begin');
    await c.query(`set local role ${role}`);
    if (sub) await c.query(`select set_config('request.jwt.claim.sub', $1, true)`, [sub]);
    const r = await c.query(sql, params);
    await c.query('commit');
    return r;
  } catch (e) {
    await c.query('rollback');
    throw e;
  } finally {
    c.release();
  }
}
const asUser = (id: string, sql: string, params: unknown[] = []) => asRole('authenticated', id, sql, params);

beforeAll(async () => {
  await pool.query('insert into auth.users (id) values ($1), ($2)', [A, B]);
});
afterAll(async () => {
  await pool.end();
});

describe('checkins RLS', () => {
  it('owner can insert and read own checkin', async () => {
    await asUser(A, `insert into checkins (trigger, text) values ('login', 'hello')`);
    const r = await asUser(A, 'select user_id, text from checkins');
    expect(r.rows).toHaveLength(1);
    expect(r.rows[0]).toEqual({ user_id: A, text: 'hello' });
  });

  it('other user sees nothing and cannot change it', async () => {
    expect((await asUser(B, 'select * from checkins')).rowCount).toBe(0);
    expect((await asUser(B, `update checkins set text = 'x'`)).rowCount).toBe(0);
    expect((await asUser(B, 'delete from checkins')).rowCount).toBe(0);
    expect((await asUser(A, 'select text from checkins')).rows[0].text).toBe('hello');
  });

  it('anon is denied', async () => {
    await expect(asRole('anon', null, 'select * from checkins')).rejects.toThrow(/permission denied/);
  });

  it('blank text rejected', async () => {
    await expect(asUser(A, `insert into checkins (trigger, text) values ('login', '   ')`)).rejects.toMatchObject({ code: '23514' });
  });

  it('text of only tabs and newlines rejected; text with surrounding newlines accepted', async () => {
    const ins = `insert into checkins (trigger, text) values ('manual', $1)`;
    await expect(asUser(A, ins, ['\n\t \r\n'])).rejects.toMatchObject({ code: '23514' });
    await expect(asUser(A, ins, ['\n  feeling ok\n'])).resolves.toBeDefined();
  });

  it('20001 chars rejected, 20000 accepted', async () => {
    const ins = `insert into checkins (trigger, text) values ('manual', $1)`;
    await expect(asUser(A, ins, ['x'.repeat(20001)])).rejects.toMatchObject({ code: '23514' });
    await expect(asUser(A, ins, ['x'.repeat(20000)])).resolves.toBeDefined();
  });

  it('unknown trigger rejected', async () => {
    await expect(asUser(A, `insert into checkins (trigger, text) values ('boot', 'hi')`)).rejects.toMatchObject({ code: '23514' });
  });
});

describe('settings', () => {
  it('default interval is 180; 29 rejected; 1440 accepted', async () => {
    await asUser(A, 'insert into settings default values');
    const r = await asUser(A, 'select checkin_interval_minutes from settings');
    expect(r.rows[0].checkin_interval_minutes).toBe(180);
    await expect(asUser(A, 'update settings set checkin_interval_minutes = 29')).rejects.toMatchObject({ code: '23514' });
    expect((await asUser(A, 'update settings set checkin_interval_minutes = 1440')).rowCount).toBe(1);
  });

  it('other user cannot see settings', async () => {
    expect((await asUser(B, 'select * from settings')).rowCount).toBe(0);
  });
});
