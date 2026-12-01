export const SPOTIFY_PORT = 43821;
export const SPOTIFY_REDIRECT_URI = `http://127.0.0.1:${SPOTIFY_PORT}/callback`;
export const SPOTIFY_SCOPES = 'user-modify-playback-state user-read-playback-state';

export interface SpotifyTokens {
  accessToken: string;
  refreshToken: string;
  /** Epoch milliseconds, a minute early so a token is never used right at expiry. */
  expiresAt: number;
}

export type SpotifyErrorKind =
  | 'reconnect'
  | 'premium'
  | 'no-device'
  | 'offline'
  | 'denied'
  | 'timeout'
  | 'port-busy'
  | 'not-configured'
  | 'unknown';

export class SpotifyError extends Error {
  constructor(
    readonly kind: SpotifyErrorKind,
    message: string = kind,
  ) {
    super(message);
    this.name = 'SpotifyError';
  }
}
