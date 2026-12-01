import { isAuthRetryableFetchError } from '@supabase/supabase-js';

export type SessionState = 'signed-in' | 'offline' | 'signed-out';

/**
 * Interprets supabase-js getSession(). A network failure while refreshing an
 * expired token keeps the stored session, so the owner is still signed in —
 * just offline right now.
 */
export function classifySession(res: { data: { session: unknown | null }; error: unknown }): SessionState {
  if (res.data.session) return 'signed-in';
  if (isAuthRetryableFetchError(res.error)) return 'offline';
  return 'signed-out';
}
