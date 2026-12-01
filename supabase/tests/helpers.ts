import { randomUUID } from 'node:crypto';
import pg from 'pg';

export const pool = new pg.Pool({ connectionString: process.env.TODI_TEST_PG });

export async function asRole(role: 'authenticated' | 'anon', sub: string | null, sql: string, params: unknown[] = []) {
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

export const asUser = (id: string, sql: string, params: unknown[] = []) => asRole('authenticated', id, sql, params);

/** Creates fresh auth users so each test file has its own owners. */
export async function createUsers(n: number): Promise<string[]> {
  const ids = Array.from({ length: n }, () => randomUUID());
  for (const id of ids) await pool.query('insert into auth.users (id) values ($1)', [id]);
  return ids;
}
