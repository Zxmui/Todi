# Todi Milestone 1 — Wellness Check-ins Desktop App Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A Windows tray app, installed with a desktop shortcut, that opens a
private wellness check-in at sign-in, unlock, wake and every 3 hours, and
saves entries to Supabase.

**Architecture:** npm-workspaces monorepo. `packages/core` holds pure,
tested logic (check-in scheduling, crisis detection, data access over a
`SupabaseClient`). `apps/desktop` is an Electron app (main / preload /
renderer, bundled with esbuild) that talks to Supabase directly as the
signed-in owner; row-level security does the protecting. `supabase/`
holds SQL migrations, tested against a local Postgres 16 with a minimal
`auth` stub. A GitHub Actions Windows job builds the NSIS installer.

**Tech Stack:** Node 22, TypeScript 7, Electron 45, electron-builder 26,
esbuild, Vitest 5, `@supabase/supabase-js` 2, Postgres 16, `pg` (tests),
`get-windows` (fullscreen detection).

**Spec:** `docs/superpowers/specs/2026-12-01-personal-agent-design.md`

### Milestones (this plan is M1 only)

| | Milestone | Delivers |
|---|---|---|
| **M1** | **Check-ins desktop app** (this plan) | Tray app, installer + desktop shortcut, sign-in, check-in window and triggers, Supabase `checkins`/`settings` |
| M2 | Spotify | Web app shell on Vercel with Spotify OAuth + playback route; music on check-in |
| M3 | Web chat + memory | Chat via AI Gateway, notes, tasks, memories (pgvector), model-based crisis check |
| M4 | Briefs | Scheduled daily brief, Windows notification |
| M5 | Screen control | "Ask Todi to do something", confirm-every-step, stop hotkey, actions log |

Each later milestone gets its own plan when M1 ships.

## Global Constraints

- Single owner. Every table has RLS: `user_id = (select auth.uid())`; no
  access for `anon`.
- The Supabase **secret key is never used in the desktop app**. Desktop uses
  `SUPABASE_URL` = `https://rrtnhzlmoisjduhefwrt.supabase.co` and the
  publishable key `sb_publishable_0n3hUNOjukziXEkNS6Ri2A_2RIcomFR`
  (public by design), committed in `apps/desktop/todi.config.json`.
- Windows only for the desktop build. Unit tests run on Linux.
- Check-in interval default **180 minutes**, configurable, min 30, max 1440.
- "Opening the computer" = `login`, `unlock`, `resume`; skipped if a check-in
  was **saved in the last 30 minutes**.
- Interval check-ins defer while idle **≥ 600 seconds** or a full-screen
  app is in front.
- Snooze = **30 minutes**.
- Todi does not reply to check-in text, except the crisis panel.
- Tone: calm, brief, kind. No diagnosis, no medical advice.
- Installer creates **desktop and Start menu shortcuts named "Todi"**; a
  second launch focuses the running instance.
- Session tokens stored only via Electron `safeStorage` (Windows DPAPI).
- Renderer windows: `contextIsolation: true`, `nodeIntegration: false`,
  `sandbox: true`; all IPC through the preload `window.todi` API.

## Review Focus

1. **Offline / Supabase unreachable when saving** — the typed text must not
   be lost: save failure keeps the window open with the text intact and
   shows "Couldn't save — check your connection. Your words are still
   here." Test in Task 5 (`saveCheckin` surfaces errors) and Task 8
   (renderer keeps text on failure).
2. **Expired or missing session at a trigger** — a check-in must not open a
   window that can't save; instead the sign-in window opens. Test in
   Task 7.
3. **Trigger storms** — unlock + resume + interval firing within seconds
   must open at most one window. Test in Task 3 (`windowOpen` → skip;
   30-minute rule).
4. **Clock moves backwards / far forward (sleep, time-zone change)** —
   negative or huge elapsed times must not crash or open repeatedly. Test
   in Task 3.
5. **Empty or whitespace-only entry, or a very long one** — Save disabled
   for blank; entries capped at 20000 characters both in UI and DB. Test in
   Task 2 (DB check) and Task 5 (`saveCheckin` rejects blank).

---

### Task 1: Monorepo scaffold and `packages/core` skeleton

**Files:**
- Modify: `package.json` (root: `"private": true`, `"workspaces": ["apps/*", "packages/*"]`, scripts `test`, `test:db`, `build`, `typecheck`; move `@supabase/*` deps into `packages/core`)
- Create: `tsconfig.base.json` (strict, `module`/`moduleResolution`: `NodeNext`, target ES2023)
- Create: `vitest.workspace.ts` (projects `packages/core`, `apps/desktop`; `supabase/tests` only via `test:db`)
- Create: `packages/core/package.json` (name `@todi/core`), `packages/core/tsconfig.json`, `packages/core/src/index.ts`, `packages/core/src/types.ts`
- Test: `packages/core/test/types.test.ts`

**Interfaces:**
- Produces (in `packages/core/src/types.ts`):
  - `type CheckinTrigger = 'login' | 'unlock' | 'resume' | 'interval' | 'manual'`
  - `interface Checkin { id: string; createdAt: string; trigger: CheckinTrigger; text: string }`
  - `interface Settings { checkinIntervalMinutes: number }`
  - `const DEFAULT_SETTINGS: Settings = { checkinIntervalMinutes: 180 }`
  - `const CHECKIN_MAX_LENGTH = 20000`

- [ ] **Step 1:** Write `types.test.ts`: `expect(DEFAULT_SETTINGS.checkinIntervalMinutes).toBe(180)`; `expect(CHECKIN_MAX_LENGTH).toBe(20000)`.
- [ ] **Step 2:** Run `npx vitest run packages/core` — expect FAIL (module not found).
- [ ] **Step 3:** Create the files above; `index.ts` re-exports `types.ts`.
- [ ] **Step 4:** Run `npm install && npx vitest run packages/core && npm run typecheck` — expect PASS.
- [ ] **Step 5:** Commit `chore: monorepo scaffold and core types`.

### Task 2: Supabase schema with RLS, tested on local Postgres

**Files:**
- Create: `supabase/migrations/20261201000000_checkins_settings.sql`
- Create: `supabase/tests/auth-stub.sql` (local-only: schema `auth`, table `auth.users(id uuid primary key)`, function `auth.uid()` returning `nullif(current_setting('request.jwt.claim.sub', true), '')::uuid`, roles `anon` and `authenticated` NOLOGIN)
- Create: `scripts/test-db.sh` (initdb into a temp dir as the `postgres` OS user — initdb refuses root — start on port `54329`, apply `auth-stub.sql` then every migration in order, run `vitest run supabase/tests` with `TODI_TEST_PG=postgres://postgres@localhost:54329/postgres`, stop and remove the cluster on exit). Binaries: `/usr/lib/postgresql/16/bin`.
- Test: `supabase/tests/rls.test.ts`

**Interfaces:**
- Produces tables:
  - `public.checkins(id uuid pk default gen_random_uuid(), user_id uuid not null default auth.uid() references auth.users(id) on delete cascade, created_at timestamptz not null default now(), trigger text not null check (trigger in ('login','unlock','resume','interval','manual')), text text not null check (char_length(btrim(text)) between 1 and 20000))`, index on `(user_id, created_at desc)`.
  - `public.settings(user_id uuid pk default auth.uid() references auth.users(id) on delete cascade, checkin_interval_minutes int not null default 180 check (checkin_interval_minutes between 30 and 1440), updated_at timestamptz not null default now())`.
  - RLS enabled on both; policies for `authenticated` only, `select/insert/update/delete` where `user_id = (select auth.uid())`; `revoke all on both from anon`; `grant select, insert, update, delete to authenticated`.

- [ ] **Step 1:** Write `rls.test.ts` (uses `pg`; helper `asUser(id, sql, params)` runs `set local role authenticated; set local request.jwt.claim.sub = '<id>'` inside a transaction). Tests:
  - `owner can insert and read own checkin` — user A inserts `('login','hello')`, select returns 1 row with `user_id = A`.
  - `other user sees nothing` — user B selects → 0 rows; B `update ... set text='x'` affects 0 rows; B `delete` affects 0 rows.
  - `anon is denied` — `set local role anon; select * from checkins` → rejects with `permission denied`.
  - `blank text rejected` — insert `'   '` → rejects (check violation, code `23514`).
  - `20001 chars rejected, 20000 accepted`.
  - `unknown trigger rejected` — `'boot'` → `23514`.
  - `settings default interval is 180; 29 rejected; 1440 accepted`.
- [ ] **Step 2:** Run `bash scripts/test-db.sh` — expect FAIL (relation `checkins` does not exist).
- [ ] **Step 3:** Write the migration per the Interfaces block (follow `.claude/skills/supabase-postgres-best-practices`, especially `security-rls-performance.md`).
- [ ] **Step 4:** Run `bash scripts/test-db.sh` — expect all PASS.
- [ ] **Step 5:** Commit `feat(db): checkins and settings tables with RLS`.

### Task 3: Check-in scheduling logic (`packages/core`)

**Files:**
- Create: `packages/core/src/schedule.ts`
- Test: `packages/core/test/schedule.test.ts`

**Interfaces:**
- Consumes: `CheckinTrigger`, `Settings` (Task 1).
- Produces:
  - `type ScheduleEvent = CheckinTrigger | 'tick'` (`tick` fires every 60 s)
  - `interface ScheduleState { startedAt: Date; lastSavedAt: Date | null; snoozedUntil: Date | null; pausedUntil: Date | null; windowOpen: boolean; pending: CheckinTrigger | null }`
  - `interface Environment { idleSeconds: number; fullscreen: boolean }`
  - `type Decision = { action: 'open'; trigger: CheckinTrigger } | { action: 'defer'; trigger: CheckinTrigger } | { action: 'skip' }`
  - `decide(state: ScheduleState, event: ScheduleEvent, env: Environment, now: Date, settings: Settings): Decision` — pure.
  - Constants: `RECENT_SAVE_MINUTES = 30`, `IDLE_DEFER_SECONDS = 600`, `SNOOZE_MINUTES = 30`.

Rules (in priority order; the tests pin them):
1. `manual` → `open/manual` unless `windowOpen` (→ `skip`; the caller focuses the window). Ignores pause, snooze, fullscreen, idle.
2. `windowOpen` → `skip`.
3. `pausedUntil > now` → `skip`.
4. `login | unlock | resume`: if `lastSavedAt` and `0 ≤ now − lastSavedAt < 30 min` → `skip`; else if `snoozedUntil > now` or `env.fullscreen` → `defer` (caller stores it as `pending`); else `open`.
5. `tick`: if `snoozedUntil > now` → `skip`. Candidate = `pending` if set, else `interval` if `now − (lastSavedAt ?? startedAt) ≥ interval`. No candidate → `skip`. If `env.fullscreen` or (candidate is `interval` and `env.idleSeconds ≥ 600`) → `skip` (stays pending/due). Else `open/candidate`.
6. Negative elapsed time (clock went back) counts as "not recent" for rule 4 and "not due" for rule 5 except when `pending` is set.

- [ ] **Step 1:** Write `schedule.test.ts` with a fixed `now = new Date('2026-12-01T12:00:00Z')`, default settings, `env = { idleSeconds: 0, fullscreen: false }`:
  - `login with no previous save opens` → `{action:'open', trigger:'login'}`
  - `unlock 29 min after a save is skipped`; `unlock 31 min after opens`
  - `resume while fullscreen defers` → `{action:'defer', trigger:'resume'}`
  - `tick opens pending once fullscreen ends` (state.pending='resume') → `open/resume`
  - `tick before 180 min skips`; `tick at exactly 180 min opens interval`
  - `tick at 180 min while idle 600s skips`; `idle 599s opens`
  - `tick during snooze skips`; `unlock during snooze defers`
  - `paused skips everything except manual`
  - `windowOpen skips unlock, tick and manual` (storm protection)
  - `manual while fullscreen opens`
  - `clock moved back: lastSavedAt one hour in the future → unlock opens, tick skips`
  - `custom interval 60 min: tick at 60 min opens`
- [ ] **Step 2:** Run `npx vitest run packages/core/test/schedule.test.ts` — expect FAIL.
- [ ] **Step 3:** Implement `decide` in `schedule.ts`; export from `index.ts`.
- [ ] **Step 4:** Run the same command — expect PASS.
- [ ] **Step 5:** Commit `feat(core): check-in scheduling rules`.

### Task 4: Crisis detection (`packages/core`)

**Files:**
- Create: `packages/core/src/crisis.ts`
- Test: `packages/core/test/crisis.test.ts`

**Interfaces:**
- Produces: `detectCrisis(text: string): boolean`; `CRISIS_MESSAGE: { body: string; linkText: string; url: string }` with exact copy:
  - body: `"It sounds like things are really heavy right now. You don't have to carry this alone — you can talk to someone today, for free."`
  - linkText: `"Find a helpline near you"`
  - url: `"https://findahelpline.com"`

Case-insensitive, whole-phrase match (tolerate extra spaces and hyphen/space variants) against: `kill myself`, `killing myself`, `end my life`, `ending my life`, `suicide`, `suicidal`, `want to die`, `wanna die`, `self harm`, `self-harm`, `hurt myself`, `hurting myself`, `no reason to live`, `better off dead`. M3 replaces this with a model check; keep the list as a fallback.

- [ ] **Step 1:** Tests: true for `"I want to die"`, `"thinking about SUICIDE"`, `"i keep wanting to   hurt myself"`, `"self harm again"`; false for `"this deadline is killing me"`, `"I could die laughing"`, `"dead tired"`, `""`.
- [ ] **Step 2:** Run — expect FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run — expect PASS.
- [ ] **Step 5:** Commit `feat(core): crisis phrase detection`.

### Task 5: Data access (`packages/core`)

**Files:**
- Create: `packages/core/src/data.ts`
- Test: `packages/core/test/data.test.ts`

**Interfaces:**
- Consumes: `SupabaseClient` from `@supabase/supabase-js`; types from Task 1.
- Produces:
  - `class TodiDataError extends Error { kind: 'offline' | 'auth' | 'invalid' | 'unknown' }`
  - `saveCheckin(db: SupabaseClient, input: { trigger: CheckinTrigger; text: string }): Promise<Checkin>` — trims; blank or > 20000 → `TodiDataError('invalid')` without a network call; maps fetch/network failure → `offline`, HTTP 401/403 or PostgREST `PGRST301` → `auth`.
  - `listCheckins(db: SupabaseClient, limit = 20): Promise<Checkin[]>` — newest first.
  - `getSettings(db: SupabaseClient): Promise<Settings>` — returns `DEFAULT_SETTINGS` when no row.
  - `updateSettings(db: SupabaseClient, patch: Partial<Settings>): Promise<Settings>` — upsert; interval outside 30–1440 → `invalid`.

- [ ] **Step 1:** Tests with a fake client (a small hand-written stub whose `from(table)` chain records calls and returns configured `{ data, error }` or throws `TypeError('fetch failed')`):
  - `saveCheckin trims and inserts {trigger, text}` and maps the row to `Checkin` (snake → camel).
  - `saveCheckin rejects blank with invalid and makes no call`.
  - `saveCheckin maps fetch failure to offline`.
  - `saveCheckin maps 401 to auth`.
  - `getSettings returns defaults when no row`.
  - `updateSettings rejects 29 with invalid`.
- [ ] **Step 2:** Run — expect FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run — expect PASS.
- [ ] **Step 5:** Commit `feat(core): check-in and settings data access`.

### Task 6: Electron app shell — tray, single instance, main window, login item

**Files:**
- Create: `apps/desktop/package.json` (name `@todi/desktop`, `main: dist/main/index.js`, deps `electron@45`, `@todi/core`, `get-windows`; devDeps `esbuild`, `electron-builder@26`), `apps/desktop/tsconfig.json`
- Create: `apps/desktop/todi.config.json` (`supabaseUrl`, `supabasePublishableKey` — values in Global Constraints)
- Create: `apps/desktop/scripts/build.mjs` (esbuild: `src/main/index.ts` → `dist/main/index.js` cjs/node; `src/preload/index.ts` → `dist/preload/index.js` cjs; `src/renderer/*.ts` → `dist/renderer/*.js` iife; copy `src/renderer/*.html|*.css` and `assets/`)
- Create: `apps/desktop/src/main/index.ts`, `src/main/tray.ts`, `src/main/windows.ts`
- Create: `apps/desktop/src/renderer/main.html`, `main.ts`, `styles.css`
- Create: `apps/desktop/assets/icon.ico`, `assets/tray.png` (simple placeholder icon)
- Test: `apps/desktop/test/tray.test.ts`

**Interfaces:**
- Produces:
  - `buildTrayMenu(state: { paused: boolean; signedIn: boolean }, actions: TrayActions): MenuItemConstructorOptions[]` in `tray.ts`, where `TrayActions = { checkInNow(): void; openTodi(): void; pause(minutes: number | null): void; resume(): void; signOut(): void; quit(): void }`. Labels, in order: `Check in now`, `Open Todi`, separator, `Pause for 1 hour` / `Pause until I resume` (or a single `Resume Todi` when paused), separator, `Sign out` (only when signed in), `Quit Todi`.
  - `showMainWindow(): BrowserWindow` in `windows.ts` — creates or focuses.
  - `index.ts`: `app.requestSingleInstanceLock()`; on `second-instance` → `showMainWindow()`; `app.setLoginItemSettings({ openAtLogin: true, args: ['--from-login'] })`; closing the main window hides it (app stays in tray).
  - Main window (M1): heading "Todi", `Check in now` button, list of the last 20 check-ins (date + first 140 chars), settings: interval minutes (30–1440) and pause/resume.

- [ ] **Step 1:** `tray.test.ts`: labels in order when signed in and not paused; paused shows `Resume Todi` and no pause items; signed out hides `Sign out`; clicking `Pause for 1 hour` calls `pause(60)`; `Pause until I resume` calls `pause(null)`.
- [ ] **Step 2:** Run `npx vitest run apps/desktop` — expect FAIL.
- [ ] **Step 3:** Implement the files.
- [ ] **Step 4:** Run tests — PASS; run `npm run build -w @todi/desktop` — exit 0 and `dist/main/index.js`, `dist/preload/index.js`, `dist/renderer/main.html` exist.
- [ ] **Step 5:** Commit `feat(desktop): tray app shell with single instance and login item`.

### Task 7: Sign-in and session persistence

**Files:**
- Create: `apps/desktop/src/main/session.ts`, `src/main/supabase.ts`
- Create: `apps/desktop/src/renderer/signin.html`, `signin.ts`
- Modify: `apps/desktop/src/main/windows.ts` (add `showSignInWindow()`), `src/main/index.ts`
- Test: `apps/desktop/test/session.test.ts`

**Interfaces:**
- Produces:
  - `createSecureStorage(deps: { encrypt(s: string): Buffer; decrypt(b: Buffer): string; isAvailable(): boolean; filePath: string; fs: Pick<typeof import('node:fs'), 'readFileSync' | 'writeFileSync' | 'existsSync' | 'rmSync'> }): { getItem(k: string): string | null; setItem(k: string, v: string): void; removeItem(k: string): void }` — stores a JSON map encrypted at `userData/session.bin`; if `isAvailable()` is false, keeps items in memory only (never plaintext on disk).
  - `getDb(): SupabaseClient` — `createClient(url, publishableKey, { auth: { storage: secureStorage, persistSession: true, autoRefreshToken: true, detectSessionInUrl: false } })`.
  - `ensureSignedIn(): Promise<boolean>` — `getSession()`; if none, `showSignInWindow()` and resolve `false`.
  - Sign-in window: email + password, "Sign in" button; errors shown inline ("Wrong email or password." / "Can't reach Todi's server — check your connection.").

- [ ] **Step 1:** Tests with fake `encrypt/decrypt` (e.g. base64) and an in-memory `fs`: round-trip `setItem/getItem`; file content is not the plaintext; `isAvailable=false` → nothing written to disk and `getItem` still works in-process; `removeItem` deletes the key.
- [ ] **Step 2:** Run — FAIL.
- [ ] **Step 3:** Implement; wire `index.ts` so startup and every trigger call `ensureSignedIn()` first (Review Focus 2); `Sign out` calls `auth.signOut()` and clears storage.
- [ ] **Step 4:** Tests PASS; build exits 0.
- [ ] **Step 5:** Commit `feat(desktop): sign-in with encrypted session storage`.

### Task 8: Check-in window and trigger wiring

**Files:**
- Create: `apps/desktop/src/main/scheduler.ts`, `src/main/environment.ts`, `src/main/ipc.ts`
- Create: `apps/desktop/src/preload/index.ts`
- Create: `apps/desktop/src/renderer/checkin.html`, `checkin.ts`
- Modify: `apps/desktop/src/main/index.ts`, `src/main/windows.ts` (add `showCheckinWindow(trigger)`)
- Test: `apps/desktop/test/scheduler.test.ts`, `apps/desktop/test/checkin-view.test.ts`

**Interfaces:**
- Consumes: `decide`, constants (Task 3); `detectCrisis`, `CRISIS_MESSAGE` (Task 4); `saveCheckin`, `getSettings`, `updateSettings`, `listCheckins`, `TodiDataError` (Task 5); `ensureSignedIn`, `getDb` (Task 7).
- Produces:
  - `createScheduler(deps: { now(): Date; getEnvironment(): Promise<Environment>; getSettings(): Promise<Settings>; ensureSignedIn(): Promise<boolean>; openCheckin(trigger: CheckinTrigger): void; focusCheckin(): void }): { handle(event: ScheduleEvent): Promise<void>; onSaved(at: Date): void; onClosed(): void; snooze(): void; pause(minutes: number | null): void; resume(): void; state(): ScheduleState }` — holds `ScheduleState`; on `defer` sets `pending`; on `open` clears `pending`, sets `windowOpen`, calls `openCheckin`; on manual-while-open calls `focusCheckin`.
  - `getEnvironment(): Promise<Environment>` — `powerMonitor.getSystemIdleTime()`; fullscreen = active window (from `get-windows`) bounds cover its display's full bounds and it isn't Todi or the desktop/shell.
  - Wiring in `index.ts`: `--from-login` arg → `handle('login')`; `powerMonitor.on('unlock-screen')` → `unlock`; `on('resume')` → `resume`; `setInterval(() => handle('tick'), 60_000)`; tray "Check in now" → `manual`.
  - Preload `window.todi`: `saveCheckin(text: string): Promise<{ ok: true; crisis: boolean } | { ok: false; message: string }>`, `snooze(): void`, `close(): void`, plus main-window calls `listCheckins()`, `getSettings()`, `updateSettings(patch)`, `pause(minutes|null)`, `resume()`.
  - Check-in window: 420×360, centred, always-on-top, no menu bar. Copy: title `Quick check-in`, subheading `Hey — it's {h:mm a}.`, prompt `What's on your mind?`, textarea (maxlength 20000), buttons `Snooze 30 min` and `Save` (Save disabled while blank/whitespace). On save failure: keep text, show the `kind`-specific message — offline: `Couldn't save — check your connection. Your words are still here.`; auth: opens sign-in, text kept. On success with `crisis: true`: replace form with `CRISIS_MESSAGE` (link opens in the default browser via `shell.openExternal`, only that exact URL allowed) and a `Close` button; otherwise close.

- [ ] **Step 1:** `scheduler.test.ts` (fake deps, fake clock): `login opens once`; `unlock and resume within 1 s open one window` (storm); `resume while fullscreen then tick after fullscreen ends opens resume`; `snooze then tick at +29 min skips, +30 min opens pending/interval`; `ensureSignedIn false → openCheckin not called`; `onSaved resets the interval clock`.
- [ ] **Step 2:** `checkin-view.test.ts` (Vitest `jsdom` environment, renderer module with a fake `window.todi`): Save disabled for `"   "`; offline failure keeps textarea value and shows the offline message; success with `crisis:true` shows the `CRISIS_MESSAGE.body` text and link to `https://findahelpline.com`.
- [ ] **Step 3:** Run both — FAIL.
- [ ] **Step 4:** Implement.
- [ ] **Step 5:** Run tests — PASS; build exits 0.
- [ ] **Step 6:** Commit `feat(desktop): check-in window with sign-in, unlock, wake and interval triggers`.

### Task 9: Windows installer with desktop shortcut (CI build)

**Files:**
- Create: `apps/desktop/electron-builder.yml`
- Create: `.github/workflows/desktop-windows.yml`
- Test: `apps/desktop/test/builder-config.test.ts`

**Interfaces:**
- `electron-builder.yml`: `appId: app.todi.desktop`, `productName: Todi`, `directories.output: release`, `files: [dist/**, package.json]`, `win.target: nsis` (x64), `win.icon: assets/icon.ico`, `nsis: { oneClick: true, perMachine: false, createDesktopShortcut: always, createStartMenuShortcut: true, shortcutName: Todi, runAfterFinish: true }`, `artifactName: Todi-Setup-${version}.exe`.
- Workflow: on `push` to `master` and `workflow_dispatch`; `runs-on: windows-latest`; Node 22; `npm ci`; `npm test`; `npm run build -w @todi/desktop`; `npx electron-builder --win --publish never` in `apps/desktop`; upload `apps/desktop/release/Todi-Setup-*.exe` as artifact `Todi-Setup`.

- [ ] **Step 1:** `builder-config.test.ts` parses the YAML (`yaml` devDep) and asserts `productName === 'Todi'`, `nsis.createDesktopShortcut === 'always'`, `nsis.createStartMenuShortcut === true`, `nsis.shortcutName === 'Todi'`, `win.target` includes `nsis`.
- [ ] **Step 2:** Run — FAIL.
- [ ] **Step 3:** Write config and workflow.
- [ ] **Step 4:** Run — PASS. Push the branch; run the workflow (`workflow_dispatch`) and confirm the job is green and the `Todi-Setup` artifact exists (`gh api repos/Zxmui/Todi/actions/runs?branch=<branch>`). If CI can't run from the branch, report it to the owner.
- [ ] **Step 5:** Commit `build(desktop): NSIS installer with desktop shortcut and Windows CI`.

### Task 10: Apply migration to the real project and owner handoff

**Files:**
- Create: `docs/todi-desktop-setup.md` (owner instructions, plain language)

- [ ] **Step 1:** Apply `supabase/migrations/20261201000000_checkins_settings.sql` to project `rrtnhzlmoisjduhefwrt` via the Supabase MCP `apply_migration` tool. If the MCP token still fails, write the exact steps for the owner to paste it into the Supabase SQL editor instead, and stop until they confirm.
- [ ] **Step 2:** Verify: `curl` `$SUPABASE_URL/rest/v1/checkins?select=id` with only the publishable key returns `[]` or 401 — never rows.
- [ ] **Step 3:** Write `docs/todi-desktop-setup.md`: create the owner login (Supabase dashboard → Authentication → Add user, email + password, auto-confirm); download the `Todi-Setup` artifact from the Actions run; Windows SmartScreen "More info → Run anyway" (installer is unsigned); what to expect (shortcut on desktop, tray icon, first check-in at next sign-in/unlock); manual test checklist: shortcut opens Todi, second click focuses it, Check in now → save → entry appears in list, lock + unlock opens a check-in, saving twice within 30 min of unlock doesn't reopen, Snooze, Pause, sign out/in, Wi-Fi off → save keeps text.
- [ ] **Step 4:** Commit `docs: Todi desktop setup and test checklist`; push.
