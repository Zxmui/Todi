import { describe, expect, it } from 'vitest';
import { buildAuthorizeUrl, challengeFor, createPkcePair, exchangeCode, refreshTokens } from '../src/main/spotify/pkce';
import { SPOTIFY_REDIRECT_URI, SPOTIFY_SCOPES } from '../src/main/spotify/types';

function fakeFetch(status: number, body: unknown) {
  const calls: Array<{ url: string; init: RequestInit }> = [];
  const fn = (async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
  }) as unknown as typeof fetch;
  return { fn, calls, form: (i = 0) => new URLSearchParams(String(calls[i]!.init.body)) };
}
const now = () => 1_000_000;

describe('PKCE', () => {
  it('verifier is 64 allowed chars', () => {
    const { verifier } = createPkcePair();
    expect(verifier).toMatch(/^[A-Za-z0-9\-._~]{64}$/);
  });

  it('challengeFor fixed vector', () => {
    expect(challengeFor('dBjftJeZ4CVP-mJ92K1s_pvUq0P0yFqMxsk9jZ6uXGzDkkTXp6xg9OQWX5NwXMRw')).toBe('IK-etHGzUIxjzskv7WmDtJ5FeR7humdXIrKz-j5W_Gw');
  });

  it('pair challenge matches its verifier', () => {
    const p = createPkcePair();
    expect(p.challenge).toBe(challengeFor(p.verifier));
  });

  it('authorize URL has all params', () => {
    const u = new URL(buildAuthorizeUrl('abc123', 'CHAL', 'STATE'));
    expect(`${u.origin}${u.pathname}`).toBe('https://accounts.spotify.com/authorize');
    expect(Object.fromEntries(u.searchParams)).toEqual({
      client_id: 'abc123',
      response_type: 'code',
      redirect_uri: 'http://127.0.0.1:43821/callback',
      code_challenge_method: 'S256',
      code_challenge: 'CHAL',
      state: 'STATE',
      scope: 'user-modify-playback-state user-read-playback-state',
    });
    expect(SPOTIFY_REDIRECT_URI).toBe('http://127.0.0.1:43821/callback');
    expect(SPOTIFY_SCOPES).toBe('user-modify-playback-state user-read-playback-state');
  });
});

describe('token exchange', () => {
  it('exchangeCode posts the right form and computes expiresAt', async () => {
    const f = fakeFetch(200, { access_token: 'AT', refresh_token: 'RT', expires_in: 3600, token_type: 'Bearer' });
    const t = await exchangeCode(f.fn, 'abc123', 'CODE', 'VERIFIER', now);
    expect(f.calls[0]!.url).toBe('https://accounts.spotify.com/api/token');
    expect(Object.fromEntries(f.form())).toEqual({
      grant_type: 'authorization_code',
      code: 'CODE',
      redirect_uri: 'http://127.0.0.1:43821/callback',
      client_id: 'abc123',
      code_verifier: 'VERIFIER',
    });
    expect(t).toEqual({ accessToken: 'AT', refreshToken: 'RT', expiresAt: 1_000_000 + 3_540_000 });
  });

  it('refresh keeps the old refresh token when omitted', async () => {
    const f = fakeFetch(200, { access_token: 'AT2', expires_in: 3600 });
    const t = await refreshTokens(f.fn, 'abc123', 'OLD', now);
    expect(Object.fromEntries(f.form())).toEqual({ grant_type: 'refresh_token', refresh_token: 'OLD', client_id: 'abc123' });
    expect(t.refreshToken).toBe('OLD');
  });

  it('refresh rotates when a new one is returned', async () => {
    const f = fakeFetch(200, { access_token: 'AT2', refresh_token: 'NEW', expires_in: 3600 });
    expect((await refreshTokens(f.fn, 'abc123', 'OLD', now)).refreshToken).toBe('NEW');
  });

  it('invalid_grant → reconnect', async () => {
    const f = fakeFetch(400, { error: 'invalid_grant', error_description: 'Refresh token revoked' });
    await expect(refreshTokens(f.fn, 'abc123', 'OLD', now)).rejects.toMatchObject({ kind: 'reconnect' });
  });

  it('fetch throws → offline', async () => {
    const fn = (async () => {
      throw new TypeError('fetch failed');
    }) as unknown as typeof fetch;
    await expect(exchangeCode(fn, 'abc123', 'C', 'V', now)).rejects.toMatchObject({ kind: 'offline' });
  });
});
