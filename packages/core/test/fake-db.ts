import type { SupabaseClient } from '@supabase/supabase-js';

export type FakeResult = { data?: unknown; error?: unknown; status?: number } | { throws: Error };

/**
 * Minimal stand-in for the supabase-js query builder: records calls and returns
 * a canned result per awaited query (one result reused, or a list used in order).
 */
export function fakeDb(results: FakeResult | FakeResult[]) {
  const queue = Array.isArray(results) ? [...results] : null;
  const next = (): FakeResult => (queue ? (queue.shift() ?? { data: null }) : (results as FakeResult));
  const calls: Array<{ method: string; args: unknown[] }> = [];
  const builder: Record<string, unknown> = {};
  for (const m of ['from', 'insert', 'upsert', 'update', 'select', 'order', 'limit', 'eq', 'single', 'maybeSingle']) {
    builder[m] = (...args: unknown[]) => {
      calls.push({ method: m, args });
      return builder;
    };
  }
  builder.then = (resolve: (v: unknown) => unknown, reject: (e: unknown) => unknown) => {
    const result = next();
    if ('throws' in result) return Promise.reject(result.throws).then(resolve, reject);
    return Promise.resolve({ data: result.data ?? null, error: result.error ?? null, status: result.status ?? 200 }).then(resolve, reject);
  };
  return { db: builder as unknown as SupabaseClient, calls };
}
