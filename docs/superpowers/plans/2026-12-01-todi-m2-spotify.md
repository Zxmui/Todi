# Todi Milestone 2 — Spotify Music on Check-ins Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** When a check-in opens, Todi starts a binaural-beats playlist on the
PC's Spotify app, signed in to Spotify from the desktop app itself.

**Architecture:** Spotify Authorization Code with PKCE runs entirely in the
Electron main process: a one-shot loopback listener on `127.0.0.1:43821`
receives the redirect, tokens are stored encrypted with `safeStorage` (the
M1 `createSecureStorage`), and a small injected-`fetch` Spotify client calls
the Web API. A `startMusic` orchestrator picks a device (launching Spotify if
needed) and never blocks the check-in. Music settings live in the Supabase
`settings` row; tokens never leave the PC.

**Tech Stack:** as M1 (Electron 45, TypeScript, Vitest 5, supabase-js 2,
Postgres 16 tests); Node `crypto` and `http`; Spotify Web API.

**Spec:** `docs/superpowers/specs/2026-12-01-personal-agent-design.md`
(Part 5, revised 2026-12-01)

## Global Constraints

- Redirect URI exactly `http://127.0.0.1:43821/callback`; scopes exactly
  `user-modify-playback-state user-read-playback-state`.
- No client secret anywhere. The Client ID lives in
  `apps/desktop/todi.config.json` as `spotifyClientId` (32 lowercase hex
  chars, or `""` until the owner provides it — then Spotify features show
  "Spotify isn't set up yet" and stay off).
- Spotify tokens: only on the PC, via `createSecureStorage` at
  `userData/spotify.bin`; never in Supabase, logs, or renderer.
- Connect gives up after **5 minutes**; device search after launching
  Spotify gives up after **15 seconds** (poll every 1 s).
- Music never blocks or delays the check-in window; failures show exactly
  `Music couldn't start` and nothing else changes.
- Todi never changes volume. Stop = pause playback.
- Default playlist search query `binaural beats focus`; skip playlists whose
  `owner.id` is `spotify`.
- Copy: playing line `♪ {playlist name}`, button `Stop`; settings buttons
  `Connect Spotify` / `Disconnect Spotify` / `Reconnect Spotify`.

## Review Focus

1. **Spotify not installed or never starts** — no device within 15 s:
   check-in works, line reads `Music couldn't start`. Test: Task 6
   `gives up after 15 seconds without a device`.
2. **Revoked or expired Spotify login** — 401 refreshes once; a rejected
   refresh token (`invalid_grant`) clears tokens and settings shows
   `Reconnect Spotify`. Test: Task 5 `invalid_grant clears tokens and
   reports reconnect`.
3. **Connect interrupted** — owner denies, closes the tab (timeout), or
   port 43821 is busy: a clear message, the listener is closed, nothing
   hangs. Tests: Task 4 `access_denied`, `times out`, `port in use`.
4. **Check-in opens while Spotify is slow or offline** — the window shows
   immediately; music state arrives later. Test: Task 7
   `opening a check-in does not wait for music`.
5. **Pasted playlist links in the wild** — `?si=` share links,
   `spotify:playlist:` URIs, album/track links and junk. Test: Task 2
   `parsePlaylistLink` cases.

---

### Task 1: Database — music settings and `music_started`

**Files:**
- Create: `supabase/migrations/20261202000000_music.sql`
- Test: `supabase/tests/music.test.ts` (reuse the `asUser` helper pattern from `rls.test.ts`; extract it to `supabase/tests/helpers.ts` and import it from both)

**Interfaces:**
- Produces columns:
  - `settings.music_enabled boolean not null default true`
  - `settings.spotify_playlist_uri text null check (spotify_playlist_uri ~ '^spotify:playlist:[A-Za-z0-9]{22}$')`
  - `settings.spotify_playlist_name text null check (char_length(spotify_playlist_name) <= 200)`
  - `checkins.music_started boolean not null default false`

- [ ] **Step 1:** Tests: `music defaults on and playlist empty` (insert default settings → `music_enabled = true`, uri and name null); `valid playlist uri accepted` (`spotify:playlist:37i9dQZF1DX8NTLI2TtZa6`); `album uri rejected` (`spotify:album:…` → `23514`); `201-char name rejected`; `checkins.music_started defaults false and can be set true`; `other user still sees no settings`.
- [ ] **Step 2:** `bash scripts/test-db.sh` — FAIL (column does not exist).
- [ ] **Step 3:** Write the migration (`alter table … add column …`).
- [ ] **Step 4:** `bash scripts/test-db.sh` — all PASS (M1 tests included).
- [ ] **Step 5:** Commit `feat(db): music settings and checkins.music_started`.

### Task 2: Core — settings fields, `musicStarted`, playlist links

**Files:**
- Modify: `packages/core/src/types.ts`, `packages/core/src/data.ts`
- Create: `packages/core/src/spotify-link.ts`
- Test: `packages/core/test/data.test.ts` (extend), `packages/core/test/spotify-link.test.ts`

**Interfaces:**
- `Settings` becomes `{ checkinIntervalMinutes: number; musicEnabled: boolean; spotifyPlaylistUri: string | null; spotifyPlaylistName: string | null }`; `DEFAULT_SETTINGS = { checkinIntervalMinutes: 180, musicEnabled: true, spotifyPlaylistUri: null, spotifyPlaylistName: null }`.
- `getSettings` selects and maps all four; `updateSettings(db, patch: Partial<Settings>)` writes only the fields present (snake_case), validating the interval as before and the URI with `parsePlaylistLink` (non-null and unparseable → `TodiDataError('invalid')`).
- `saveCheckin(db, input: { trigger; text; musicStarted?: boolean })` inserts `music_started: input.musicStarted ?? false`.
- `parsePlaylistLink(input: string): string | null` — returns `spotify:playlist:<22-char id>` for `https://open.spotify.com/playlist/<id>` (with or without `?si=…`, with or without an `intl-xx/` segment) and for `spotify:playlist:<id>`; otherwise `null`.

- [ ] **Step 1:** Tests:
  - link cases: `https://open.spotify.com/playlist/37i9dQZF1DX8NTLI2TtZa6?si=abc123` → `spotify:playlist:37i9dQZF1DX8NTLI2TtZa6`; `https://open.spotify.com/intl-de/playlist/37i9dQZF1DX8NTLI2TtZa6` → same; `spotify:playlist:37i9dQZF1DX8NTLI2TtZa6` → same; `  <link with spaces>  ` trimmed → same; `https://open.spotify.com/album/1A2GTWGtFfWp7KSQTwWOyo` → `null`; `spotify:track:…` → `null`; `not a link` → `null`; `https://evil.example/playlist/37i9dQZF1DX8NTLI2TtZa6` → `null`.
  - data: `getSettings maps music fields`; `defaults when no row include musicEnabled true`; `updateSettings writes only given fields` (patch `{ musicEnabled: false }` → upsert values contain `music_enabled: false` and no `checkin_interval_minutes`); `updateSettings rejects an album link with invalid`; `saveCheckin sends music_started true when given`.
- [ ] **Step 2:** `npx vitest run packages/core` — FAIL.
- [ ] **Step 3:** Implement; export `parsePlaylistLink` from `index.ts`.
- [ ] **Step 4:** `npx vitest run packages/core && npm run typecheck` — PASS (fix desktop call sites the type change breaks: `ipc.ts` settings handler accepts the new fields — see Task 7).
- [ ] **Step 5:** Commit `feat(core): music settings, music_started and playlist links`.

### Task 3: PKCE and token exchange

**Files:**
- Create: `apps/desktop/src/main/spotify/pkce.ts`, `apps/desktop/src/main/spotify/types.ts`
- Test: `apps/desktop/test/spotify-pkce.test.ts`

**Interfaces:**
- `types.ts`: `interface SpotifyTokens { accessToken: string; refreshToken: string; expiresAt: number /* epoch ms */ }`; `type SpotifyErrorKind = 'reconnect' | 'premium' | 'no-device' | 'offline' | 'denied' | 'timeout' | 'port-busy' | 'not-configured' | 'unknown'`; `class SpotifyError extends Error { kind: SpotifyErrorKind }`; constants `SPOTIFY_REDIRECT_URI = 'http://127.0.0.1:43821/callback'`, `SPOTIFY_PORT = 43821`, `SPOTIFY_SCOPES = 'user-modify-playback-state user-read-playback-state'`.
- `challengeFor(verifier: string): string` — base64url(SHA-256(verifier)), no padding.
- `createPkcePair(): { verifier: string; challenge: string }` — verifier 64 chars from `[A-Za-z0-9-._~]`; `challenge = challengeFor(verifier)`.
- `buildAuthorizeUrl(clientId: string, challenge: string, state: string): string` — `https://accounts.spotify.com/authorize` with `client_id, response_type=code, redirect_uri, code_challenge_method=S256, code_challenge, state, scope`.
- `exchangeCode(fetchFn: typeof fetch, clientId: string, code: string, verifier: string, now: () => number): Promise<SpotifyTokens>` and `refreshTokens(fetchFn, clientId: string, refreshToken: string, now): Promise<SpotifyTokens>` — POST form to `https://accounts.spotify.com/api/token`; `expiresAt = now() + (expires_in − 60) * 1000`; refresh keeps the old refresh token when the response omits one; `invalid_grant` → `SpotifyError('reconnect')`; network failure → `offline`.

- [ ] **Step 1:** Tests: `verifier is 64 allowed chars`; `challengeFor fixed vector`: `challengeFor('dBjftJeZ4CVP-mJ92K1s_pvUq0P0yFqMxsk9jZ6uXGzDkkTXp6xg9OQWX5NwXMRw')` → `'IK-etHGzUIxjzskv7WmDtJ5FeR7humdXIrKz-j5W_Gw'` (computed independently with `openssl`/Node); `pair challenge matches its verifier`; `authorize URL has all params` (parse with `URL`, assert each); `exchangeCode posts the right form` (fake fetch captures body: `grant_type=authorization_code`, `code`, `redirect_uri`, `client_id`, `code_verifier`) and computes `expiresAt` with `now = () => 1_000_000` and `expires_in 3600` → `1_000_000 + 3_540_000`; `refresh keeps old refresh token when omitted`; `refresh rotates when a new one is returned`; `invalid_grant → reconnect`; `fetch throws → offline`.
- [ ] **Step 2:** `npx vitest run apps/desktop/test/spotify-pkce.test.ts` — FAIL.
- [ ] **Step 3:** Implement with `node:crypto` (`randomBytes`, `createHash('sha256')`).
- [ ] **Step 4:** Run — PASS.
- [ ] **Step 5:** Commit `feat(desktop): Spotify PKCE and token exchange`.

### Task 4: One-shot loopback redirect listener

**Files:**
- Create: `apps/desktop/src/main/spotify/redirect-listener.ts`
- Test: `apps/desktop/test/spotify-redirect.test.ts`

**Interfaces:**
- `waitForRedirect(opts: { port: number; state: string; timeoutMs: number }): Promise<string /* code */>` — `http.createServer` bound to `127.0.0.1` only; handles only `GET /callback`; on matching `state` and `code` → responds 200 HTML `Spotify is connected to Todi. You can close this tab.` and resolves; `error=access_denied` → responds `Spotify wasn't connected. You can close this tab.` and rejects `SpotifyError('denied')`; wrong `state` → 400 and keeps waiting; other paths → 404; timeout → `timeout`; listen `EADDRINUSE` → `port-busy`. The server is closed in every outcome.

- [ ] **Step 1:** Tests (use a free port per test, e.g. 43900+n): `resolves with the code for the right state`; `wrong state is ignored, then right state resolves`; `access_denied rejects with denied`; `times out` (timeoutMs 50 → `timeout`); `port in use rejects with port-busy` (occupy the port with another server first); `server is closed afterwards` (a second `fetch` to the port fails with a connection error).
- [ ] **Step 2:** Run — FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run — PASS.
- [ ] **Step 5:** Commit `feat(desktop): Spotify sign-in redirect listener`.

### Task 5: Spotify Web API client with token refresh

**Files:**
- Create: `apps/desktop/src/main/spotify/client.ts`
- Test: `apps/desktop/test/spotify-client.test.ts`

**Interfaces:**
- `interface TokenStore { get(): SpotifyTokens | null; set(t: SpotifyTokens): void; clear(): void }`
- `interface SpotifyDevice { id: string; name: string; type: string; isActive: boolean }`
- `createSpotifyClient(deps: { fetch: typeof fetch; clientId: string; tokens: TokenStore; now(): number }): SpotifyClient` with:
  - `isConnected(): boolean`
  - `listDevices(): Promise<SpotifyDevice[]>` — `GET /v1/me/player/devices`
  - `play(deviceId: string, contextUri: string): Promise<void>` — `PUT /v1/me/player/play?device_id=…` body `{ context_uri }`
  - `pause(): Promise<void>` — `PUT /v1/me/player/pause`
  - `findPlaylist(query: string): Promise<{ uri: string; name: string } | null>` — `GET /v1/search?type=playlist&limit=10&q=…`; skip `null` items and `owner.id === 'spotify'`.
  - `playlistName(uri: string): Promise<string | null>` — `GET /v1/playlists/{id}?fields=name`; 404/403 → `null` (new apps can't read Spotify's own playlists).
- Behaviour: refresh first when `expiresAt <= now()`; on a 401 refresh once and retry once; `invalid_grant` → `tokens.clear()` + `reconnect`; 403 with `error.reason === 'PREMIUM_REQUIRED'` → `premium`; 404 `NO_ACTIVE_DEVICE` → `no-device`; no tokens → `reconnect`; network → `offline`.

- [ ] **Step 1:** Tests with a scripted fake fetch: `listDevices maps fields`; `expired token refreshes before the call and stores the new tokens`; `401 refreshes once and retries`; `second 401 after refresh → reconnect` (no loop); `invalid_grant clears tokens and reports reconnect`; `403 PREMIUM_REQUIRED → premium`; `findPlaylist skips Spotify-owned and null items` (items `[null, {owner:{id:'spotify'}}, {uri:'spotify:playlist:AAA…', name:'Binaural Focus', owner:{id:'someone'}}]` → second real one); `play sends device_id and context_uri`; `playlistName returns null on 404`; `no tokens → reconnect without calling fetch`.
- [ ] **Step 2:** Run — FAIL.
- [ ] **Step 3:** Implement (API base `https://api.spotify.com/v1`, bearer header).
- [ ] **Step 4:** Run — PASS.
- [ ] **Step 5:** Commit `feat(desktop): Spotify Web API client with token refresh`.

### Task 6: `startMusic` orchestrator

**Files:**
- Create: `apps/desktop/src/main/spotify/music.ts`
- Test: `apps/desktop/test/spotify-music.test.ts`

**Interfaces:**
- `pickDevice(devices: SpotifyDevice[], hostname: string): SpotifyDevice | null` — first `type === 'Computer'` whose name equals `hostname` (case-insensitive), else first `type === 'Computer'`, else first `isActive`, else `null`.
- `type MusicResult = { started: true; playlistName: string } | { started: false; reason: SpotifyErrorKind | 'disabled' | 'no-playlist' }`
- `startMusic(deps: { client: SpotifyClient; settings: Settings; hostname: string; launchSpotify(): void; sleep(ms: number): Promise<void>; configured: boolean }): Promise<MusicResult>` — never throws. Order: not configured → `not-configured`; `!settings.musicEnabled` → `disabled`; not connected → `reconnect`; no playlist uri → `no-playlist`; devices → pick; none → `launchSpotify()` then poll `listDevices` every 1000 ms up to 15 tries; still none → `no-device`; `play`.

- [ ] **Step 1:** Tests (fake client, fake `sleep` that records calls): `picks this PC by hostname`; `falls back to the active device`; `launches Spotify and plays once the device appears on the 3rd poll` (`launchSpotify` called once, `sleep` called 3×); `gives up after 15 seconds without a device` (15 polls, `{started:false, reason:'no-device'}`); `music off → disabled with no client calls`; `not connected → reconnect`; `premium error → reason premium, no throw`; `not configured → not-configured`.
- [ ] **Step 2:** Run — FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run — PASS.
- [ ] **Step 5:** Commit `feat(desktop): start the check-in playlist on this PC's Spotify`.

### Task 7: Wiring — connect, settings UI, check-in music line

**Files:**
- Create: `apps/desktop/src/main/spotify/connect.ts`, `apps/desktop/src/main/spotify/session.ts`
- Create: `apps/desktop/src/renderer/music-settings-view.ts`
- Modify: `apps/desktop/todi.config.json` (`"spotifyClientId": ""`), `src/main/ipc.ts`, `src/main/index.ts`, `src/main/save-checkin.ts`, `src/main/window-options.ts` (check-in height 400), `src/preload/api.ts`, `src/preload/index.ts`, `src/renderer/checkin.html`, `checkin-view.ts`, `main.html`, `main.ts`, `styles.css`
- Test: `apps/desktop/test/spotify-connect.test.ts`, `apps/desktop/test/spotify-session.test.ts`, `apps/desktop/test/music-settings-view.test.ts`, extend `apps/desktop/test/checkin-view.test.ts`, `apps/desktop/test/save-checkin.test.ts`

**Interfaces:**
- `connectSpotify(deps: { clientId: string; openUrl(url: string): void; waitForRedirect: typeof waitForRedirect; exchange(code: string, verifier: string): Promise<SpotifyTokens>; tokens: TokenStore; settings: Settings; findPlaylist(): Promise<{ uri: string; name: string } | null>; saveSettings(patch: Partial<Settings>): Promise<void> }): Promise<{ ok: true; playlistName: string | null } | { ok: false; message: string }>` — empty `clientId` → `Spotify isn't set up yet.`; random 32-byte base64url `state`; on success stores tokens and, if `settings.spotifyPlaylistUri` is null, saves the found playlist. Messages: denied `Spotify wasn't connected.`; timeout `Connecting to Spotify timed out — try again.`; port-busy `Another app is using Todi's Spotify sign-in port. Close it and try again.`; other `Couldn't connect to Spotify — try again.`
- `createMusicSession(deps: { start(): Promise<MusicResult>; send(state: MusicState): void }): { onCheckinOpened(): void; musicStarted(): boolean; stop(pause: () => Promise<void>): Promise<void> }` where `type MusicState = { state: 'playing'; name: string } | { state: 'failed' } | { state: 'off' }`. `onCheckinOpened` returns synchronously and sends the state when `start` settles: started → `playing`; reason `disabled`, `not-configured` or `no-playlist` → `off`; every other reason (including `reconnect`) → `failed`.
- `handleSave` deps gain `musicStarted(): boolean`, passed to `saveCheckin` as `musicStarted`.
- Preload adds: `spotifyStatus(): Promise<{ configured: boolean; connected: boolean; needsReconnect: boolean; playlistName: string | null; musicEnabled: boolean }>`, `connectSpotify()`, `disconnectSpotify()`, `setPlaylistLink(link: string): Promise<{ ok: true; name: string } | { ok: false; message: string }>` (link parsed with `parsePlaylistLink`; name from `client.playlistName`, else `Your playlist`; bad link → `That's not a Spotify playlist link.`), `setMusicEnabled(on: boolean)`, `stopMusic()`, `onMusicState(cb: (s: MusicState) => void)`.
- Check-in window: line `<p id="music" hidden>` above the buttons; `playing` → `♪ {name}` + `Stop` button; `failed` → `Music couldn't start`; `off` → hidden. Stop calls `stopMusic()` and hides the line.
- Main window settings: "Music" section — checkbox `Play music when a check-in opens`; status text (`Not connected` / `Connected — ♪ {name}` / `Spotify isn't set up yet.` / `Spotify needs reconnecting.`); buttons `Connect Spotify` / `Reconnect Spotify` / `Disconnect Spotify`; text input `Paste a Spotify playlist link` with `Use playlist`.

- [ ] **Step 1:** Tests:
  - connect: `empty client id → not set up message, no browser`; `success stores tokens and saves the found playlist`; `keeps an existing playlist`; `denied → message, no tokens stored`; `opens the authorize URL with the same state the listener waits for`.
  - session: `opening a check-in does not wait for music` (start returns a never-settling promise; `onCheckinOpened()` returns and `send` not yet called); `playing state sent with the playlist name`; `premium failure sends failed`; `disabled sends off`; `musicStarted true only after a successful start`.
  - save: `passes musicStarted to save`.
  - check-in view: `playing shows ♪ name and Stop`; `Stop calls stopMusic and hides the line`; `failed shows Music couldn't start`; `off keeps the line hidden`.
  - settings view (jsdom, mount on a fragment of `main.html`): `not configured shows the message and disables Connect`; `connected shows playlist and Disconnect`; `needsReconnect shows Reconnect Spotify`; `album link shows "That's not a Spotify playlist link."`.
- [ ] **Step 2:** Run — FAIL.
- [ ] **Step 3:** Implement and wire: tokens via `createSecureStorage` at `userData/spotify.bin` (key `tokens`); `launchSpotify` = `shell.openExternal('spotify:')`; `hostname` = `os.hostname()`; `openCheckin` in `index.ts` calls `musicSession.onCheckinOpened()` after `showCheckinWindow`; music state sent to the check-in window via `webContents.send('todi:music-state', s)` (queued until `did-finish-load`).
- [ ] **Step 4:** `npm test && npm run typecheck && npm run build -w @todi/desktop` — PASS / clean.
- [ ] **Step 5:** Commit `feat(desktop): connect Spotify and play music on check-ins`.

### Task 8: Config check, docs, CI

**Files:**
- Modify: `apps/desktop/test/builder-config.test.ts` (or new `config.test.ts`), `docs/todi-desktop-setup.md`

- [ ] **Step 1:** Test `spotifyClientId is empty or 32 lowercase hex chars` and `no Spotify client secret in config` (no key matching `/secret/i`).
- [ ] **Step 2:** Run — PASS once Task 7's config exists (if it passes immediately, temporarily set an invalid value to watch it fail, then restore).
- [ ] **Step 3:** Setup doc: add migration 3; "Set up Spotify (optional)": create the developer app (name Todi, redirect `http://127.0.0.1:43821/callback`, Web API), send the Client ID to Claude (not the secret), then **Connect Spotify** in Todi's settings; checklist items: music starts on Check in now, Stop pauses, Spotify closed → it opens and plays within ~15 s, music off → silent, paste a playlist link.
- [ ] **Step 4:** Push; confirm the `Desktop (Windows)` run is green and `Todi-Setup` exists.
- [ ] **Step 5:** Commit `docs: Spotify setup and checklist`.
- [ ] **Step 6 (when the owner sends the Client ID):** set `spotifyClientId`, run tests, commit `config: Spotify client id`, push.
