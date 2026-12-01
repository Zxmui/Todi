import { createHash, randomBytes } from 'node:crypto';
import { SPOTIFY_REDIRECT_URI, SPOTIFY_SCOPES, SpotifyError, type SpotifyTokens } from './types';

const VERIFIER_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-._~';
const TOKEN_URL = 'https://accounts.spotify.com/api/token';

export function challengeFor(verifier: string): string {
  return createHash('sha256').update(verifier).digest('base64url');
}

export function createPkcePair(): { verifier: string; challenge: string } {
  const bytes = randomBytes(64);
  const verifier = Array.from(bytes, (b) => VERIFIER_CHARS[b % VERIFIER_CHARS.length]).join('');
  return { verifier, challenge: challengeFor(verifier) };
}

export function buildAuthorizeUrl(clientId: string, challenge: string, state: string): string {
  const u = new URL('https://accounts.spotify.com/authorize');
  u.search = new URLSearchParams({
    client_id: clientId,
    response_type: 'code',
    redirect_uri: SPOTIFY_REDIRECT_URI,
    code_challenge_method: 'S256',
    code_challenge: challenge,
    state,
    scope: SPOTIFY_SCOPES,
  }).toString();
  return u.toString();
}

interface TokenResponse { access_token: string; refresh_token?: string; expires_in: number }

async function postToken(fetchFn: typeof fetch, form: Record<string, string>): Promise<TokenResponse> {
  let res: Response;
  try {
    res = await fetchFn(TOKEN_URL, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams(form).toString(),
    });
  } catch (e) {
    throw new SpotifyError('offline', e instanceof Error ? e.message : String(e));
  }
  const body = (await res.json().catch(() => ({}))) as Partial<TokenResponse> & { error?: string };
  if (!res.ok) {
    if (body.error === 'invalid_grant') throw new SpotifyError('reconnect', 'Spotify sign-in is no longer valid');
    throw new SpotifyError('unknown', `Spotify token request failed (${res.status})`);
  }
  if (!body.access_token || typeof body.expires_in !== 'number') throw new SpotifyError('unknown', 'Unexpected token response');
  return body as TokenResponse;
}

const toTokens = (r: TokenResponse, fallbackRefresh: string | null, now: () => number): SpotifyTokens => {
  const refreshToken = r.refresh_token ?? fallbackRefresh;
  if (!refreshToken) throw new SpotifyError('unknown', 'No refresh token returned');
  return { accessToken: r.access_token, refreshToken, expiresAt: now() + (r.expires_in - 60) * 1000 };
};

export async function exchangeCode(fetchFn: typeof fetch, clientId: string, code: string, verifier: string, now: () => number): Promise<SpotifyTokens> {
  const r = await postToken(fetchFn, {
    grant_type: 'authorization_code',
    code,
    redirect_uri: SPOTIFY_REDIRECT_URI,
    client_id: clientId,
    code_verifier: verifier,
  });
  return toTokens(r, null, now);
}

export async function refreshTokens(fetchFn: typeof fetch, clientId: string, refreshToken: string, now: () => number): Promise<SpotifyTokens> {
  const r = await postToken(fetchFn, { grant_type: 'refresh_token', refresh_token: refreshToken, client_id: clientId });
  return toTokens(r, refreshToken, now);
}
