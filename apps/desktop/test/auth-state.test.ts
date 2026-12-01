import { AuthApiError, AuthRetryableFetchError } from '@supabase/supabase-js';
import { describe, expect, it } from 'vitest';
import { classifySession } from '../src/main/auth-state';

describe('classifySession', () => {
  it('a session means signed in', () => {
    expect(classifySession({ data: { session: { access_token: 'x' } }, error: null })).toBe('signed-in');
  });

  it('no session and no error means signed out', () => {
    expect(classifySession({ data: { session: null }, error: null })).toBe('signed-out');
  });

  it('a network failure while refreshing an expired token means offline, not signed out', () => {
    expect(classifySession({ data: { session: null }, error: new AuthRetryableFetchError('fetch failed', 0) })).toBe('offline');
  });

  it('a rejected refresh token means signed out', () => {
    expect(classifySession({ data: { session: null }, error: new AuthApiError('Invalid Refresh Token', 400, 'refresh_token_not_found') })).toBe('signed-out');
  });
});
